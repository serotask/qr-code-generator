/*
 * serotask QR decoder — written from the QR specification (ISO/IEC 18004) and standard image-processing
 * techniques. No third-party code, no dependencies.
 *
 * Pipeline: luma -> binarize -> find finder patterns -> pick a triple -> map the module grid onto the image
 * (affine, refined with the alignment pattern) -> sample modules -> read format/version info -> un-mask ->
 * de-interleave -> Reed-Solomon -> parse payload.
 */
import {
  type EncoderEcl,
  qrAlignmentPositions,
  qrBlockInfo,
  qrFormatBits,
  qrFunctionMask,
  qrMaskBit,
  qrRawModules,
  qrVersionBits,
} from '../encoder';
import type { QrInversionMode, QrPoint, QrScanResult } from '../models';
import { type BitImage, adaptiveBinarize, invertImage, otsuBinarize, toLuma } from './binarize';
import { type FinderCandidate, findFinderPatterns } from './finder';
import { parsePayload } from './payload';
import { rsCorrect } from './reedsolomon';
import { type Homography, type Pt, findAlignmentPattern, findAlignmentPatternGray, mapPoint, solveHomography } from './transform';

export interface DecodeEngineOptions {
  /** Default 'attemptBoth'. */
  inversionAttempts?: QrInversionMode;
  /** 'fast' tries fewer thresholding strategies (good for live video). Default 'thorough'. */
  effort?: 'fast' | 'thorough';
}

const LEVELS: EncoderEcl[] = ['L', 'M', 'Q', 'H'];

const bitCount = (n: number): number => {
  let c = 0;
  for (let v = n >>> 0; v; v >>>= 1) c += v & 1;
  return c;
};

// ---- format / version information ---------------------------------------------------------------

const FORMAT_TABLE = LEVELS.flatMap((ecl) => Array.from({ length: 8 }, (_, mask) => ({ ecl, mask, word: qrFormatBits(ecl, mask) })));
const VERSION_WORDS = Array.from({ length: 34 }, (_, i) => ({ version: i + 7, word: qrVersionBits(i + 7) }));

function readFormat(bits: Uint8Array, dim: number): { ecl: EncoderEcl; mask: number } | null {
  const at = (r: number, c: number) => bits[r * dim + c];
  let first = 0;
  let second = 0;
  for (let i = 0; i < 15; i++) {
    const [r1, c1] = i <= 5 ? [i, 8] : i === 6 ? [7, 8] : i === 7 ? [8, 8] : i === 8 ? [8, 7] : [8, 14 - i];
    const [r2, c2] = i < 8 ? [8, dim - 1 - i] : [dim - 15 + i, 8];
    first |= at(r1, c1) << i;
    second |= at(r2, c2) << i;
  }
  let best: { ecl: EncoderEcl; mask: number; dist: number } | null = null;
  for (const entry of FORMAT_TABLE) {
    const dist = Math.min(bitCount(first ^ entry.word), bitCount(second ^ entry.word));
    if (!best || dist < best.dist) best = { ecl: entry.ecl, mask: entry.mask, dist };
  }
  return best && best.dist <= 3 ? best : null;
}

function readVersion(bits: Uint8Array, dim: number): number | null {
  let first = 0;
  let second = 0;
  for (let i = 0; i < 18; i++) {
    const a = dim - 11 + (i % 3);
    const b = Math.floor(i / 3);
    first |= bits[b * dim + a] << i;
    second |= bits[a * dim + b] << i;
  }
  let best: { version: number; dist: number } | null = null;
  for (const entry of VERSION_WORDS) {
    const dist = Math.min(bitCount(first ^ entry.word), bitCount(second ^ entry.word));
    if (!best || dist < best.dist) best = { version: entry.version, dist };
  }
  return best && best.dist <= 3 ? best.version : null;
}

// ---- grid -> codewords -> text -------------------------------------------------------------------

const functionCache = new Map<number, boolean[][]>();

function readCodewords(bits: Uint8Array, dim: number, version: number, mask: number): number[] {
  let fixed = functionCache.get(version);
  if (!fixed) {
    fixed = qrFunctionMask(version);
    functionCache.set(version, fixed);
  }
  const totalBits = Math.floor(qrRawModules(version) / 8) * 8;
  const out = new Array<number>(totalBits / 8).fill(0);
  let k = 0;
  for (let right = dim - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < dim; v++) {
      for (let j = 0; j < 2; j++) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? dim - 1 - v : v;
        if (fixed[row][col] || k >= totalBits) continue;
        const bit = bits[row * dim + col] ^ (qrMaskBit(mask, row, col) ? 1 : 0);
        out[k >>> 3] |= bit << (7 - (k & 7));
        k++;
      }
    }
  }
  return out;
}

interface GridResult {
  text: string;
  bytes: number[];
  version: number;
  ecl: EncoderEcl;
  mask: number;
  corrected: number;
}

function decodeGrid(bits: Uint8Array, dim: number): GridResult | null {
  const version = (dim - 17) / 4;
  if (version >= 7) {
    const stated = readVersion(bits, dim);
    if (stated !== null && stated !== version) return null;
  }
  const format = readFormat(bits, dim);
  if (!format) return null;

  const codewords = readCodewords(bits, dim, version, format.mask);
  const { blocks, eccPerBlock } = qrBlockInfo(version, format.ecl);
  const total = codewords.length;
  const shortBlocks = blocks - (total % blocks);
  const shortDataLen = Math.floor(total / blocks) - eccPerBlock;

  const dataBlocks: number[][] = Array.from({ length: blocks }, (_, j) => new Array<number>(shortDataLen + (j < shortBlocks ? 0 : 1)).fill(0));
  const eccBlocks: number[][] = Array.from({ length: blocks }, () => new Array<number>(eccPerBlock).fill(0));
  let idx = 0;
  for (let i = 0; i <= shortDataLen; i++) for (let j = 0; j < blocks; j++) if (i < dataBlocks[j].length) dataBlocks[j][i] = codewords[idx++];
  for (let i = 0; i < eccPerBlock; i++) for (let j = 0; j < blocks; j++) eccBlocks[j][i] = codewords[idx++];

  const data: number[] = [];
  let corrected = 0;
  for (let j = 0; j < blocks; j++) {
    const block = dataBlocks[j].concat(eccBlocks[j]);
    const fixed = rsCorrect(block, eccPerBlock);
    if (fixed < 0) return null;
    corrected += fixed;
    data.push(...block.slice(0, dataBlocks[j].length));
  }
  const payload = parsePayload(data, version);
  if (!payload) return null;
  return { text: payload.text, bytes: payload.bytes, version, ecl: format.ecl, mask: format.mask, corrected };
}

function transpose(bits: Uint8Array, dim: number): Uint8Array {
  const out = new Uint8Array(bits.length);
  for (let r = 0; r < dim; r++) for (let c = 0; c < dim; c++) out[c * dim + r] = bits[r * dim + c];
  return out;
}

const OFFSETS: Pt[] = [[0, 0], [-0.3, 0], [0.3, 0], [0, -0.3], [0, 0.3]];

function sampleGrid(img: BitImage, h: Homography, dim: number): Uint8Array | null {
  const bits = new Uint8Array(dim * dim);
  let outside = 0;
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      let dark = 0;
      let valid = 0;
      for (const [du, dv] of OFFSETS) {
        const [x, y] = mapPoint(h, c + 0.5 + du, r + 0.5 + dv);
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        if (xi < 0 || yi < 0 || xi >= img.width || yi >= img.height) continue;
        valid++;
        dark += img.data[yi * img.width + xi];
      }
      if (valid === 0) outside++;
      bits[r * dim + c] = dark * 2 > valid ? 1 : 0;
    }
  }
  return outside > dim * dim * 0.04 ? null : bits;
}

/**
 * Sample the grid from the grayscale image instead of the thresholded one: every module is the average of a few
 * pixels, and its colour is decided against the mean of the modules around it. More tolerant of blur and uneven light.
 */
function sampleGridGray(luma: Uint8Array, width: number, height: number, h: Homography, dim: number, radius = 3): Uint8Array | null {
  const values = new Float64Array(dim * dim);
  let outside = 0;
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      let sum = 0;
      let valid = 0;
      for (const [du, dv] of OFFSETS) {
        const [x, y] = mapPoint(h, c + 0.5 + du, r + 0.5 + dv);
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        if (xi < 0 || yi < 0 || xi >= width || yi >= height) continue;
        valid++;
        sum += luma[yi * width + xi];
      }
      if (valid === 0) outside++;
      values[r * dim + c] = valid ? sum / valid : 255;
    }
  }
  if (outside > dim * dim * 0.04) return null;

  const stride = dim + 1;
  const integral = new Float64Array(stride * stride);
  for (let r = 0; r < dim; r++) {
    let row = 0;
    for (let c = 0; c < dim; c++) {
      row += values[r * dim + c];
      integral[(r + 1) * stride + c + 1] = integral[r * stride + c + 1] + row;
    }
  }
  const bits = new Uint8Array(dim * dim);
  for (let r = 0; r < dim; r++) {
    const r0 = Math.max(0, r - radius);
    const r1 = Math.min(dim - 1, r + radius);
    for (let c = 0; c < dim; c++) {
      const c0 = Math.max(0, c - radius);
      const c1 = Math.min(dim - 1, c + radius);
      const area = (r1 - r0 + 1) * (c1 - c0 + 1);
      const sum = integral[(r1 + 1) * stride + c1 + 1] - integral[r0 * stride + c1 + 1] - integral[(r1 + 1) * stride + c0] + integral[r0 * stride + c0];
      bits[r * dim + c] = values[r * dim + c] < sum / area ? 1 : 0;
    }
  }
  return bits;
}

// ---- finder triples -----------------------------------------------------------------------------

type Triple = [FinderCandidate, FinderCandidate, FinderCandidate];

/** Order three finders as [top-left, top-right, bottom-left] and score how square-like the layout is (lower = better). */
function orderTriple(a: FinderCandidate, b: FinderCandidate, c: FinderCandidate): { triple: Triple; score: number } | null {
  const d = (p: FinderCandidate, q: FinderCandidate) => Math.hypot(p.x - q.x, p.y - q.y);
  const ab = d(a, b);
  const ac = d(a, c);
  const bc = d(b, c);
  let corner = a;
  let p = b;
  let q = c;
  if (ab >= ac && ab >= bc) {
    corner = c;
    p = a;
    q = b;
  } else if (ac >= ab && ac >= bc) {
    corner = b;
    p = a;
    q = c;
  }
  const v1: Pt = [p.x - corner.x, p.y - corner.y];
  const v2: Pt = [q.x - corner.x, q.y - corner.y];
  const l1 = Math.hypot(...v1);
  const l2 = Math.hypot(...v2);
  if (l1 === 0 || l2 === 0) return null;
  const cos = Math.abs((v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2));
  const lengthRatio = Math.max(l1, l2) / Math.min(l1, l2);
  const sizes = [a.size, b.size, c.size];
  const sizeRatio = Math.max(...sizes) / Math.min(...sizes);
  const module = (a.size + b.size + c.size) / 3;
  if (cos > 0.5 || lengthRatio > 1.9 || sizeRatio > 1.8 || Math.min(l1, l2) / module < 9) return null;

  const cross = v1[0] * v2[1] - v1[1] * v2[0];
  const triple: Triple = cross > 0 ? [corner, p, q] : [corner, q, p];
  return { triple, score: cos + Math.log(lengthRatio) + 0.5 * Math.log(sizeRatio) };
}

function rankTriples(cands: FinderCandidate[]): Triple[] {
  const scored: Array<{ triple: Triple; score: number }> = [];
  for (let i = 0; i < cands.length; i++)
    for (let j = i + 1; j < cands.length; j++)
      for (let k = j + 1; k < cands.length; k++) {
        const o = orderTriple(cands[i], cands[j], cands[k]);
        if (o) scored.push(o);
      }
  scored.sort((x, y) => x.score - y.score);
  return scored.slice(0, 8).map((s) => s.triple);
}

interface Frame {
  img: BitImage;
  /** Grayscale oriented like `img` (dark = low). */
  luma: Uint8Array;
}

/**
 * Count the alternating modules of the timing pattern between two finder patterns. Between the finders (modules 7 to
 * dim-8 of row/column 6) every module flips colour, so dim = transitions + 15. Returns null if the profile is flat.
 */
function timingTransitions(luma: Uint8Array, width: number, height: number, from: Pt, to: Pt): number | null {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const steps = Math.max(8, Math.round(length * 2));
  const profile: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = Math.floor(from[0] + ((to[0] - from[0]) * i) / steps);
    const y = Math.floor(from[1] + ((to[1] - from[1]) * i) / steps);
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    profile.push(luma[y * width + x]);
  }
  // light smoothing, then hysteresis thresholding
  const smooth = profile.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let k = -1; k <= 1; k++) {
      const v = profile[i + k];
      if (v !== undefined) {
        sum += v;
        n++;
      }
    }
    return sum / n;
  });
  const lo = Math.min(...smooth);
  const hi = Math.max(...smooth);
  if (hi - lo < 30) return null;
  const mid = (lo + hi) / 2;
  const margin = (hi - lo) * 0.15;
  let state = smooth[0] < mid;
  let count = 0;
  for (const v of smooth) {
    if (state && v > mid + margin) {
      state = false;
      count++;
    } else if (!state && v < mid - margin) {
      state = true;
      count++;
    }
  }
  return count;
}

/**
 * Cheap plausibility test for a candidate grid: when the grid is laid over the image, the three finder patterns must
 * look like finder patterns. Rejects false finder triples before any expensive work is done.
 */
function looksLikeQr(frame: Frame, h: Homography, dim: number): boolean {
  const { luma, img } = frame;
  const value = (u: number, v: number): number => {
    let sum = 0;
    let n = 0;
    for (const [du, dv] of OFFSETS) {
      const [x, y] = mapPoint(h, u + du, v + dv);
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      if (xi < 0 || yi < 0 || xi >= img.width || yi >= img.height) continue;
      sum += luma[yi * img.width + xi];
      n++;
    }
    return n ? sum / n : -1;
  };

  // Each finder is calibrated on its own so uneven lighting across the code does not matter. Only the cells that are the
  // same for square, rounded and circular eyes are tested: the 3x3 core and the middle of each side of the ring
  // are dark, the light ring in between is light; corners are skipped.
  let matched = 0;
  let tested = 0;
  for (const [r0, c0] of [[0, 0], [0, dim - 7], [dim - 7, 0]]) {
    const dark: number[] = [];
    const light: number[] = [];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const dr = Math.abs(r - 3);
        const dc = Math.abs(c - 3);
        const ring = Math.max(dr, dc);
        if (Math.min(dr, dc) > 1 && ring >= 2) continue;
        const v = value(c0 + c + 0.5, r0 + r + 0.5);
        if (v < 0) return false;
        (ring === 2 ? light : dark).push(v);
      }
    }
    const meanDark = dark.reduce((x, y) => x + y, 0) / dark.length;
    const meanLight = light.reduce((x, y) => x + y, 0) / light.length;
    if (meanLight - meanDark < 10) return false;
    const threshold = (meanDark + meanLight) / 2;
    for (const v of dark) if (v < threshold) matched++;
    for (const v of light) if (v >= threshold) matched++;
    tested += dark.length + light.length;
  }
  return matched / tested >= 0.78;
}

/** Locate the remaining alignment patterns and re-fit the grid mapping through all control points. */
function refineWithAlignments(frame: Frame, h: Homography, dim: number, finders: Pt[], bottomRight: Pt): Homography | null {
  const centers = qrAlignmentPositions((dim - 17) / 4);
  const last = centers.length - 1;
  const from: Pt[] = [[3.5, 3.5], [dim - 3.5, 3.5], [3.5, dim - 3.5], [dim - 6.5, dim - 6.5]];
  const to: Pt[] = [...finders, bottomRight];
  let current = h;
  let extra = 0;
  for (let i = 0; i <= last; i++) {
    for (let j = 0; j <= last; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0) || (i === last && j === last)) continue;
      const u = centers[j] + 0.5;
      const v = centers[i] + 0.5;
      const found = findAlignmentPatternGray(frame.luma, frame.img.width, frame.img.height, current, u, v, 3);
      if (!found) continue;
      from.push([u, v]);
      to.push(found);
      extra++;
      const fit = solveHomography(from, to);
      if (fit) current = fit;
    }
  }
  return extra > 0 ? current : null;
}

/** Candidate dimensions (21, 25, ... 177), most likely first. */
function candidateDimensions(frame: Frame, tl: FinderCandidate, tr: FinderCandidate, bl: FinderCandidate): number[] {
  const moduleSize = (tl.size + tr.size + bl.size) / 3;
  const raw = (Math.hypot(tr.x - tl.x, tr.y - tl.y) + Math.hypot(bl.x - tl.x, bl.y - tl.y)) / 2 / moduleSize + 7;

  const along = (a: FinderCandidate, b: FinderCandidate, side: FinderCandidate, offset: number): number | null => {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const ux: Pt = [(b.x - a.x) / len, (b.y - a.y) / len];
    const sl = Math.hypot(side.x - a.x, side.y - a.y);
    const uy: Pt = [(side.x - a.x) / sl, (side.y - a.y) / sl];
    const ms = (a.size + b.size) / 2;
    const start: Pt = [a.x + ux[0] * 4 * ms + uy[0] * offset * ms, a.y + ux[1] * 4 * ms + uy[1] * offset * ms];
    const end: Pt = [b.x - ux[0] * 4 * ms + uy[0] * offset * ms, b.y - ux[1] * 4 * ms + uy[1] * offset * ms];
    const t = timingTransitions(frame.luma, frame.img.width, frame.img.height, start, end);
    return t === null ? null : t + 15;
  };
  // the timing row is 3 modules from the finder centres; probe a little either side in case the estimate of the module size is off
  const estimates: number[] = [];
  for (const offset of [3, 2.6, 3.4]) {
    for (const e of [along(tl, tr, bl, offset), along(tl, bl, tr, offset)]) if (e !== null) estimates.push(e);
  }
  const closestValid = (value: number) => 17 + 4 * Math.min(40, Math.max(1, Math.round((value - 17) / 4)));
  const votes = new Map<number, number>();
  for (const e of estimates) votes.set(closestValid(e), (votes.get(closestValid(e)) ?? 0) + 1);
  const ranked = [...votes.entries()].sort((x, y) => y[1] - x[1]).map(([d]) => d);
  const targets = [...ranked, raw];

  const valid: number[] = [];
  for (let d = 21; d <= 177; d += 4) valid.push(d);
  const closest = (value: number) => valid.reduce((best, d) => (Math.abs(d - value) < Math.abs(best - value) ? d : best));
  const ordered: number[] = [];
  for (const t of targets) {
    const base = closest(t);
    for (const d of [base, base + 4, base - 4]) if (d >= 21 && d <= 177 && !ordered.includes(d)) ordered.push(d);
  }
  return ordered.slice(0, 6);
}

/**
 * Run lengths are measured along the pixel rows/columns, so a code rotated by theta looks 1/cos(theta) bigger than it
 * is (up to 41% at 45 degrees). Scale the module-size estimates back using the orientation of the finder triple.
 */
function correctForRotation([tl, tr, bl]: Triple): Triple {
  const theta = Math.atan2(tr.y - tl.y, tr.x - tl.x);
  const quarter = Math.PI / 2;
  const fold = ((theta % quarter) + quarter) % quarter;
  const k = Math.cos(Math.min(fold, quarter - fold));
  const scale = (c: FinderCandidate): FinderCandidate => ({ ...c, size: c.size * k });
  return [scale(tl), scale(tr), scale(bl)];
}

/** Sample the grid with several strategies and decode it. */
function decodeWith(frame: Frame, h: Homography, dim: number): GridResult | null {
  const { img, luma } = frame;
  const samplers = [
    () => sampleGridGray(luma, img.width, img.height, h, dim, 3),
    () => sampleGrid(img, h, dim),
    () => sampleGridGray(luma, img.width, img.height, h, dim, 2),
    () => sampleGridGray(luma, img.width, img.height, h, dim, 5),
  ];
  for (const sampler of samplers) {
    const bits = sampler();
    if (!bits) continue;
    const decoded = decodeGrid(bits, dim) ?? decodeGrid(transpose(bits, dim), dim); // second try handles mirrored codes
    if (decoded) return decoded;
  }
  return null;
}

/** Offsets (in modules) around a control point, nearest first, used when the extrapolated corner is slightly off. */
function perturbations(dim: number): Pt[] {
  const range = Math.max(2, dim * 0.1);
  const step = 0.75;
  const out: Pt[] = [];
  for (let dy = -range; dy <= range + 1e-9; dy += step) {
    for (let dx = -range; dx <= range + 1e-9; dx += step) if (dx !== 0 || dy !== 0) out.push([dx, dy]);
  }
  out.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
  return out.slice(0, 60);
}

function tryTriple(frame: Frame, rawTriple: Triple): QrScanResult | null {
  const img = frame.img;
  const [tl, tr, bl] = correctForRotation(rawTriple);
  const dims = candidateDimensions(frame, tl, tr, bl);

  const build = (decoded: GridResult, h: Homography, dim: number, alignment?: Pt): QrScanResult => {
    const pt = (u: number, v: number): QrPoint => {
      const [x, y] = mapPoint(h, u, v);
      return { x, y };
    };
    return {
      data: decoded.text,
      binaryData: decoded.bytes,
      version: decoded.version,
      errorCorrectionLevel: decoded.ecl,
      mask: decoded.mask,
      correctedErrors: decoded.corrected,
      location: {
        topLeftCorner: pt(0, 0),
        topRightCorner: pt(dim, 0),
        bottomRightCorner: pt(dim, dim),
        bottomLeftCorner: pt(0, dim),
        topLeftFinderPattern: { x: tl.x, y: tl.y },
        topRightFinderPattern: { x: tr.x, y: tr.y },
        bottomLeftFinderPattern: { x: bl.x, y: bl.y },
        ...(alignment ? { bottomRightAlignmentPattern: { x: alignment[0], y: alignment[1] } } : {}),
      },
    };
  };

  for (const dim of dims) {
    const fourth: Pt = [tr.x + bl.x - tl.x, tr.y + bl.y - tl.y];
    const near = dim - 3.5;
    const finders: Pt[] = [[tl.x, tl.y], [tr.x, tr.y], [bl.x, bl.y]];
    const h0 = solveHomography([[3.5, 3.5], [near, 3.5], [3.5, near], [near, near]], [...finders, fourth]);
    if (!h0 || !looksLikeQr(frame, h0, dim)) continue;

    const attempts: Array<{ h: Homography; alignment?: Pt }> = [];
    const alignments: Pt[] = [];
    if (dim >= 25) {
      const a = findAlignmentPatternGray(frame.luma, img.width, img.height, h0, dim - 6.5, dim - 6.5, Math.max(6, dim * 0.2));
      if (a) alignments.push(a);
      const b = findAlignmentPattern(img, h0, dim);
      if (b && !(a && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1)) alignments.push(b);
      for (const alignment of alignments) {
        const h1 = solveHomography([[3.5, 3.5], [near, 3.5], [3.5, near], [dim - 6.5, dim - 6.5]], [...finders, alignment]);
        if (!h1) continue;
        // bigger codes carry more alignment patterns: use them as extra control points to follow paper bend / lens distortion
        const refined = dim >= 45 ? refineWithAlignments(frame, h1, dim, finders, alignment) : null;
        if (refined) attempts.push({ h: refined, alignment });
        attempts.push({ h: h1, alignment });
      }
    }
    attempts.push({ h: h0 });

    for (const attempt of attempts) {
      const decoded = decodeWith(frame, attempt.h, dim);
      if (decoded) return build(decoded, attempt.h, dim, attempt.alignment);
    }

    // Fallback for strong perspective: nudge the far corner (or the alignment pattern) by small steps and retry.
    const ex: Pt = [(tr.x - tl.x) / (dim - 7), (tr.y - tl.y) / (dim - 7)];
    const ey: Pt = [(bl.x - tl.x) / (dim - 7), (bl.y - tl.y) / (dim - 7)];
    const anchors: Array<{ u: number; p: Pt; alignment?: Pt }> = [{ u: near, p: fourth }];
    if (alignments[0]) anchors.unshift({ u: dim - 6.5, p: alignments[0], alignment: alignments[0] });
    for (const anchor of anchors) {
      for (const [dx, dy] of perturbations(dim)) {
        const moved: Pt = [anchor.p[0] + dx * ex[0] + dy * ey[0], anchor.p[1] + dx * ex[1] + dy * ey[1]];
        const h = solveHomography([[3.5, 3.5], [near, 3.5], [3.5, near], [anchor.u, anchor.u]], [...finders, moved]);
        if (!h) continue;
        const decoded = decodeWith(frame, h, dim);
        if (decoded) return build(decoded, h, dim, anchor.alignment ? moved : undefined);
      }
    }
  }
  return null;
}

function decodeBinary(frame: Frame): QrScanResult | null {
  const candidates = findFinderPatterns(frame.img);
  if (candidates.length < 3) return null;
  for (const triple of rankTriples(candidates)) {
    const result = tryTriple(frame, triple);
    if (result) return result;
  }
  return null;
}

/** Decode a QR code from raw RGBA pixels. Returns null if none is found. */
export function decodeQr(rgba: Uint8ClampedArray, width: number, height: number, options: DecodeEngineOptions = {}): QrScanResult | null {
  if (width < 21 || height < 21 || rgba.length < width * height * 4) return null;
  const luma = toLuma(rgba, width, height);
  const shortSide = Math.min(width, height);
  const odd = (n: number) => n | 1;

  const strategies: Array<() => BitImage> = [
    () => adaptiveBinarize(luma, width, height, odd(Math.max(25, Math.round(shortSide / 8))), 0.1),
    () => otsuBinarize(luma, width, height),
    () => adaptiveBinarize(luma, width, height, odd(Math.max(15, Math.round(shortSide / 24))), 0.06),
    () => adaptiveBinarize(luma, width, height, odd(Math.max(41, Math.round(shortSide / 3))), 0.12),
  ];
  const active = options.effort === 'fast' ? strategies.slice(0, 2) : strategies;

  const mode = options.inversionAttempts ?? 'attemptBoth';
  const passes: boolean[] = mode === 'dontInvert' ? [false] : mode === 'onlyInvert' ? [true] : mode === 'invertFirst' ? [true, false] : [false, true];

  let lumaInverted: Uint8Array | null = null;
  for (const strategy of active) {
    const binary = strategy();
    for (const inverted of passes) {
      if (inverted && !lumaInverted) lumaInverted = luma.map((v) => 255 - v);
      const result = decodeBinary(inverted ? { img: invertImage(binary), luma: lumaInverted as Uint8Array } : { img: binary, luma });
      if (result) return result;
    }
  }
  return null;
}
