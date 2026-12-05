/*
 * serotask QR encoder — written from the QR Code Model 2 specification (ISO/IEC 18004).
 * No third-party code, no dependencies. Supports versions 1-40, error correction L/M/Q/H and the
 * numeric, alphanumeric and byte (UTF-8) modes. The best mode is picked automatically for the whole text.
 */

import { GF_EXP, gfMul } from '../gf';

export type EncoderEcl = 'L' | 'M' | 'Q' | 'H';

export interface QrEncodeOptions {
  /** Default 'M'. */
  errorCorrectionLevel?: EncoderEcl;
  /** Smallest / largest version to consider (1-40). Defaults 1 / 40. */
  minVersion?: number;
  maxVersion?: number;
  /** Force a mask pattern 0-7 (default: the one with the lowest penalty). */
  mask?: number;
}

export interface QrMatrix {
  /** Modules per side (21 for version 1 ... 177 for version 40). */
  readonly size: number;
  readonly version: number;
  readonly errorCorrectionLevel: EncoderEcl;
  readonly mask: number;
  /** Row-major, 1 = dark module, index = row * size + column. */
  readonly data: Uint8Array;
  get(row: number, col: number): boolean;
  /** True for finder / alignment / timing / format / version modules (everything that is not data). */
  isFunction(row: number, col: number): boolean;
}

// ---- spec tables (index 0 unused, versions 1-40; levels in the order L, M, Q, H) ----------------

const ECC_CODEWORDS_PER_BLOCK: Record<EncoderEcl, number[]> = {
  L: [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};

const BLOCK_COUNT: Record<EncoderEcl, number[]> = {
  L: [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};

/** 2-bit code written into the format information for each level. */
const FORMAT_BITS: Record<EncoderEcl, number> = { L: 1, M: 0, Q: 3, H: 2 };

const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

type Mode = 'numeric' | 'alphanumeric' | 'byte';
const MODE_BITS: Record<Mode, number> = { numeric: 0b0001, alphanumeric: 0b0010, byte: 0b0100 };

// ---- helpers ------------------------------------------------------------------------------------

/** Number of modules (data + error correction + remainder) in a version, i.e. everything except function patterns. */
export function qrRawModules(version: number): number {
  let n = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const a = Math.floor(version / 7) + 2;
    n -= (25 * a - 10) * a - 55;
    if (version >= 7) n -= 36;
  }
  return n;
}

/** Data codewords available in a version at a given error correction level. */
export function qrDataCodewords(version: number, ecl: EncoderEcl): number {
  return Math.floor(qrRawModules(version) / 8) - ECC_CODEWORDS_PER_BLOCK[ecl][version] * BLOCK_COUNT[ecl][version];
}

/** Block structure used by the spec tables (exposed for verification). */
export function qrBlockInfo(version: number, ecl: EncoderEcl): { blocks: number; eccPerBlock: number } {
  return { blocks: BLOCK_COUNT[ecl][version], eccPerBlock: ECC_CODEWORDS_PER_BLOCK[ecl][version] };
}

/** Centres of the alignment patterns (row/column coordinates) for a version. */
export function qrAlignmentPositions(version: number): number[] {
  if (version === 1) return [];
  if (version === 23) return [6, 30, 54, 74, 102]; // the spec table deviates from the general formula here
  const count = Math.floor(version / 7) + 2;
  const size = version * 4 + 17;
  const step = version === 32 ? 26 : Math.ceil((size - 13) / (count * 2 - 2)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < count; pos -= step) result.splice(1, 0, pos);
  return result;
}

function pickMode(text: string): Mode {
  if (/^[0-9]*$/.test(text)) return 'numeric';
  for (const ch of text) if (!ALNUM.includes(ch)) return 'byte';
  return 'alphanumeric';
}

function countBits(mode: Mode, version: number): number {
  const tier = version <= 9 ? 0 : version <= 26 ? 1 : 2;
  return { numeric: [10, 12, 14], alphanumeric: [9, 11, 13], byte: [8, 16, 16] }[mode][tier];
}

function pushBits(out: number[], value: number, length: number): void {
  for (let i = length - 1; i >= 0; i--) out.push((value >>> i) & 1);
}

function payload(text: string, mode: Mode): { count: number; bits: number[] } {
  const bits: number[] = [];
  if (mode === 'numeric') {
    for (let i = 0; i < text.length; i += 3) {
      const chunk = text.slice(i, i + 3);
      pushBits(bits, parseInt(chunk, 10), chunk.length * 3 + 1);
    }
    return { count: text.length, bits };
  }
  if (mode === 'alphanumeric') {
    for (let i = 0; i < text.length; i += 2) {
      if (i + 1 < text.length) pushBits(bits, ALNUM.indexOf(text[i]) * 45 + ALNUM.indexOf(text[i + 1]), 11);
      else pushBits(bits, ALNUM.indexOf(text[i]), 6);
    }
    return { count: text.length, bits };
  }
  const bytes = new TextEncoder().encode(text);
  for (const b of bytes) pushBits(bits, b, 8);
  return { count: bytes.length, bits };
}

// ---- Reed-Solomon over GF(256) (arithmetic lives in ../gf) ------------------------------------------

/** Generator polynomial coefficients (without the leading 1) for `degree` error correction codewords. */
function generatorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly.slice(1);
}

function reedSolomon(data: number[], degree: number): number[] {
  const gen = generatorPoly(degree);
  const rem = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.shift();
    rem.push(0);
    if (factor !== 0) for (let i = 0; i < degree; i++) rem[i] ^= gfMul(gen[i], factor);
  }
  return rem;
}

// ---- codewords ----------------------------------------------------------------------------------

/**
 * Final codeword sequence (data + error correction, interleaved) for a given version.
 * Throws if the text does not fit.
 */
export function encodeQrCodewords(text: string, ecl: EncoderEcl, version: number): number[] {
  const mode = pickMode(text);
  const { count, bits: payloadBits } = payload(text, mode);
  const capacityBits = qrDataCodewords(version, ecl) * 8;
  const ccBits = countBits(mode, version);
  if (count >= 1 << ccBits || 4 + ccBits + payloadBits.length > capacityBits) {
    throw new Error('serotask: text is too long for this QR version / error correction level');
  }

  const bits: number[] = [];
  pushBits(bits, MODE_BITS[mode], 4);
  pushBits(bits, count, ccBits);
  bits.push(...payloadBits);
  pushBits(bits, 0, Math.min(4, capacityBits - bits.length)); // terminator
  while (bits.length % 8 !== 0) bits.push(0);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  }
  for (let pad = 0xec; data.length < capacityBits / 8; pad ^= 0xec ^ 0x11) data.push(pad);

  // split into blocks, add error correction, interleave
  const { blocks, eccPerBlock } = qrBlockInfo(version, ecl);
  const totalCodewords = Math.floor(qrRawModules(version) / 8);
  const shortBlocks = blocks - (totalCodewords % blocks);
  const shortDataLen = Math.floor(totalCodewords / blocks) - eccPerBlock;

  const dataBlocks: number[][] = [];
  const eccBlocks: number[][] = [];
  let pos = 0;
  for (let i = 0; i < blocks; i++) {
    const len = shortDataLen + (i < shortBlocks ? 0 : 1);
    const block = data.slice(pos, pos + len);
    pos += len;
    dataBlocks.push(block);
    eccBlocks.push(reedSolomon(block, eccPerBlock));
  }

  const out: number[] = [];
  for (let i = 0; i <= shortDataLen; i++) {
    for (const block of dataBlocks) if (i < block.length) out.push(block[i]);
  }
  for (let i = 0; i < eccPerBlock; i++) for (const block of eccBlocks) out.push(block[i]);
  return out;
}

// ---- matrix -------------------------------------------------------------------------------------

/** Remainder of `value * 2^genDegree` divided by the BCH generator polynomial (used for format / version info). */
function bchRemainder(value: number, generator: number, genDegree: number): number {
  let rem = value << genDegree;
  for (let bit = 31 - Math.clz32(rem); bit >= genDegree; bit--) {
    if ((rem >>> bit) & 1) rem ^= generator << (bit - genDegree);
  }
  return rem;
}

function maskTest(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0: return (row + col) % 2 === 0;
    case 1: return row % 2 === 0;
    case 2: return col % 3 === 0;
    case 3: return (row + col) % 3 === 0;
    case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5: return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6: return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    default: return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
  }
}

class Builder {
  readonly size: number;
  readonly dark: boolean[][];
  readonly fixed: boolean[][];

  constructor(readonly version: number, readonly ecl: EncoderEcl) {
    this.size = version * 4 + 17;
    this.dark = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false));
    this.fixed = Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false));
    this.drawFunctionPatterns();
  }

  private set(row: number, col: number, dark: boolean): void {
    this.dark[row][col] = dark;
    this.fixed[row][col] = true;
  }

  private drawFunctionPatterns(): void {
    const n = this.size;
    for (let i = 0; i < n; i++) {
      this.set(6, i, i % 2 === 0); // timing
      this.set(i, 6, i % 2 === 0);
    }
    for (const [r, c] of [[3, 3], [3, n - 4], [n - 4, 3]]) this.finder(r, c);

    const pos = qrAlignmentPositions(this.version);
    const last = pos.length - 1;
    pos.forEach((r, i) =>
      pos.forEach((c, j) => {
        const clashesWithFinder = (i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0);
        if (!clashesWithFinder) this.alignment(r, c);
      }),
    );

    this.drawFormat(0); // reserve the area; the real value is written after masking
    this.drawVersion();
  }

  private finder(cr: number, cc: number): void {
    for (let dr = -4; dr <= 4; dr++) {
      for (let dc = -4; dc <= 4; dc++) {
        const r = cr + dr;
        const c = cc + dc;
        if (r < 0 || c < 0 || r >= this.size || c >= this.size) continue;
        const ring = Math.max(Math.abs(dr), Math.abs(dc));
        this.set(r, c, ring !== 2 && ring !== 4);
      }
    }
  }

  private alignment(cr: number, cc: number): void {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) this.set(cr + dr, cc + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
  }

  private drawVersion(): void {
    if (this.version < 7) return;
    const bits = (this.version << 12) | bchRemainder(this.version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >>> i) & 1) === 1;
      const a = this.size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      this.set(b, a, bit);
      this.set(a, b, bit);
    }
  }

  drawFormat(mask: number): void {
    const n = this.size;
    const data = (FORMAT_BITS[this.ecl] << 3) | mask;
    const bits = ((data << 10) | bchRemainder(data, 0x537, 10)) ^ 0x5412;
    const bit = (i: number) => ((bits >>> i) & 1) === 1;
    // first copy (around the top-left finder)
    for (let i = 0; i <= 5; i++) this.set(i, 8, bit(i));
    this.set(7, 8, bit(6));
    this.set(8, 8, bit(7));
    this.set(8, 7, bit(8));
    for (let i = 9; i < 15; i++) this.set(8, 14 - i, bit(i));
    // second copy (top-right and bottom-left finders)
    for (let i = 0; i < 8; i++) this.set(8, n - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) this.set(n - 15 + i, 8, bit(i));
    this.set(n - 8, 8, true); // the always-dark module
  }

  placeCodewords(codewords: number[]): void {
    const n = this.size;
    let bitIndex = 0;
    const totalBits = codewords.length * 8;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5; // skip the vertical timing column
      for (let v = 0; v < n; v++) {
        for (let j = 0; j < 2; j++) {
          const col = right - j;
          const upward = ((right + 1) & 2) === 0;
          const row = upward ? n - 1 - v : v;
          if (this.fixed[row][col] || bitIndex >= totalBits) continue;
          this.dark[row][col] = ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex++;
        }
      }
    }
  }

  applyMask(mask: number): void {
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        if (!this.fixed[r][c] && maskTest(mask, r, c)) this.dark[r][c] = !this.dark[r][c];
      }
    }
  }

  penalty(): number {
    const n = this.size;
    const d = this.dark;
    let score = 0;

    // 1: runs of 5+ same-colour modules in a row/column
    for (let a = 0; a < n; a++) {
      for (const horizontal of [true, false]) {
        let run = 1;
        for (let b = 1; b <= n; b++) {
          const same = b < n && (horizontal ? d[a][b] === d[a][b - 1] : d[b][a] === d[b - 1][a]);
          if (same) run++;
          else {
            if (run >= 5) score += 3 + (run - 5);
            run = 1;
          }
        }
      }
    }
    // 2: 2x2 blocks of one colour
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        if (d[r][c] === d[r][c + 1] && d[r][c] === d[r + 1][c] && d[r][c] === d[r + 1][c + 1]) score += 3;
      }
    }
    // 3: finder-like 1:1:3:1:1 patterns with four light modules on one side
    const A = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    const B = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    for (let a = 0; a < n; a++) {
      for (let b = 0; b + 11 <= n; b++) {
        for (const horizontal of [true, false]) {
          let isA = true;
          let isB = true;
          for (let k = 0; k < 11 && (isA || isB); k++) {
            const v = (horizontal ? d[a][b + k] : d[b + k][a]) ? 1 : 0;
            if (v !== A[k]) isA = false;
            if (v !== B[k]) isB = false;
          }
          if (isA) score += 40;
          if (isB) score += 40;
        }
      }
    }
    // 4: balance of dark and light modules
    let dark = 0;
    for (const row of d) for (const v of row) if (v) dark++;
    const total = n * n;
    score += Math.max(0, Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return score;
  }
}

/** The 15 format-information bits (error correction level + mask, BCH protected, XOR-masked). */
export function qrFormatBits(ecl: EncoderEcl, mask: number): number {
  const data = (FORMAT_BITS[ecl] << 3) | mask;
  return ((data << 10) | bchRemainder(data, 0x537, 10)) ^ 0x5412;
}

/** The 18 version-information bits (versions 7-40). */
export function qrVersionBits(version: number): number {
  return (version << 12) | bchRemainder(version, 0x1f25, 12);
}

/** True if the data module at (row, col) is inverted by the given mask pattern (0-7). */
export function qrMaskBit(mask: number, row: number, col: number): boolean {
  return maskTest(mask, row, col);
}

/** Which modules of a version are function patterns (finder, timing, alignment, format, version) and carry no data. */
export function qrFunctionMask(version: number): boolean[][] {
  return new Builder(version, 'L').fixed;
}

/**
 * Encode text into a QR matrix.
 * @throws if the text does not fit in version 40 at the requested error correction level.
 */
export function encodeQr(text: string, options: QrEncodeOptions = {}): QrMatrix {
  if (typeof text !== 'string' || text.length === 0) {
    throw new Error('serotask: QR text must be a non-empty string');
  }
  const ecl = options.errorCorrectionLevel ?? 'M';
  if (!(ecl in FORMAT_BITS)) throw new Error(`serotask: unknown error correction level "${ecl}"`);
  const minV = Math.max(1, options.minVersion ?? 1);
  const maxV = Math.min(40, options.maxVersion ?? 40);

  const mode = pickMode(text);
  const { count, bits } = payload(text, mode);
  let version = 0;
  for (let v = minV; v <= maxV; v++) {
    if (count < 1 << countBits(mode, v) && 4 + countBits(mode, v) + bits.length <= qrDataCodewords(v, ecl) * 8) {
      version = v;
      break;
    }
  }
  if (version === 0) throw new Error('serotask: text is too long to fit in a QR code at this error correction level');

  const builder = new Builder(version, ecl);
  builder.placeCodewords(encodeQrCodewords(text, ecl, version));

  let mask = options.mask ?? -1;
  if (mask < 0 || mask > 7) {
    let best = Infinity;
    for (let m = 0; m < 8; m++) {
      builder.applyMask(m);
      builder.drawFormat(m);
      const p = builder.penalty();
      builder.applyMask(m); // undo
      if (p < best) {
        best = p;
        mask = m;
      }
    }
  }
  builder.applyMask(mask);
  builder.drawFormat(mask);

  const size = builder.size;
  const data = new Uint8Array(size * size);
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) data[r * size + c] = builder.dark[r][c] ? 1 : 0;
  return {
    size,
    version,
    errorCorrectionLevel: ecl,
    mask,
    data,
    get: (row, col) => row >= 0 && col >= 0 && row < size && col < size && data[row * size + col] === 1,
    isFunction: (row, col) => row >= 0 && col >= 0 && row < size && col < size && builder.fixed[row][col],
  };
}
