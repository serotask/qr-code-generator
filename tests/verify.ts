/**
 * Verifies serotask's encoder and decoder (both original code).
 *   npm test        (uses tsx, ~1 min)
 *
 * 1. published example: "HELLO WORLD" version 1-M codewords
 * 2. Reed-Solomon: random errors up to the limit are repaired, more are detected
 * 3. payload parser: numeric, alphanumeric, byte (UTF-8 / Shift-JIS guess), kanji, ECI
 * 4. round trip: every version and level filled to capacity, rendered, decoded
 * 5. image conditions: rotation, perspective, blur, noise, uneven light, inversion, transparency
 * 6. error cases
 */
import { decodeQr } from '../projects/serotask/core/src/decoder';
import { parsePayload } from '../projects/serotask/core/src/decoder/payload';
import { rsCorrect } from '../projects/serotask/core/src/decoder/reedsolomon';
import { solveHomography } from '../projects/serotask/core/src/decoder/transform';
import { encodeQr, encodeQrCodewords } from '../projects/serotask/core/src/encoder';
import type { EncoderEcl } from '../projects/serotask/core/src/encoder';

declare const process: { exit(code: number): never };

const LEVELS: EncoderEcl[] = ['L', 'M', 'Q', 'H'];
let failures = 0;
const check = (ok: boolean, message: string) => {
  if (!ok) {
    failures++;
    console.error('FAIL:', message);
  }
};

let seed = 20240607;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const gauss = () => {
  let s = 0;
  for (let i = 0; i < 6; i++) s += rnd();
  return (s - 3) / 0.7071;
};

// ---- rendering helpers --------------------------------------------------------------------------
interface Gray {
  g: Float32Array;
  n: number;
}

function render(text: string, ecl: EncoderEcl, scale = 6, quiet = 4, version?: number): Gray {
  const m = encodeQr(text, { errorCorrectionLevel: ecl, minVersion: version, maxVersion: version });
  const n = (m.size + quiet * 2) * scale;
  const g = new Float32Array(n * n).fill(235);
  for (let r = 0; r < m.size; r++)
    for (let c = 0; c < m.size; c++)
      if (m.get(r, c))
        for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) g[((r + quiet) * scale + y) * n + (c + quiet) * scale + x] = 25;
  return { g, n };
}

/** Place the square image into an `out` x `out` frame, rotated by `deg` and keystoned by `tilt`. */
function warp(src: Gray, out: number, deg: number, tilt = 0, fill = 0.62): Gray {
  const a = (out * fill) / 2;
  const ang = (deg * Math.PI) / 180;
  const cs = Math.cos(ang);
  const sn = Math.sin(ang);
  const base: Array<[number, number]> = [[-a * (1 - tilt), -a], [a * (1 - tilt), -a], [a, a], [-a, a]];
  const dst = base.map(([x, y]) => [out / 2 + x * cs - y * sn, out / 2 + x * sn + y * cs] as [number, number]);
  const H = solveHomography(dst, [[0, 0], [src.n, 0], [src.n, src.n], [0, src.n]])!;
  const g = new Float32Array(out * out).fill(235);
  for (let y = 0; y < out; y++) {
    for (let x = 0; x < out; x++) {
      const d = H[6] * x + H[7] * y + 1;
      const sx = (H[0] * x + H[1] * y + H[2]) / d;
      const sy = (H[3] * x + H[4] * y + H[5]) / d;
      if (sx < 0 || sy < 0 || sx >= src.n - 1 || sy >= src.n - 1) continue;
      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const s = src.g;
      g[y * out + x] =
        s[y0 * src.n + x0] * (1 - fx) * (1 - fy) + s[y0 * src.n + x0 + 1] * fx * (1 - fy) + s[(y0 + 1) * src.n + x0] * (1 - fx) * fy + s[(y0 + 1) * src.n + x0 + 1] * fx * fy;
    }
  }
  return { g, n: out };
}

function blur(img: Gray, r: number): Gray {
  const { g, n } = img;
  const tmp = new Float32Array(g.length);
  const out = new Float32Array(g.length);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let s = 0;
      let k = 0;
      for (let d = -r; d <= r; d++) if (x + d >= 0 && x + d < n) (s += g[y * n + x + d]), k++;
      tmp[y * n + x] = s / k;
    }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let s = 0;
      let k = 0;
      for (let d = -r; d <= r; d++) if (y + d >= 0 && y + d < n) (s += tmp[(y + d) * n + x]), k++;
      out[y * n + x] = s / k;
    }
  return { g: out, n };
}

function toRgba(img: Gray, o: { noise?: number; gradient?: number; invert?: boolean; alpha?: boolean } = {}): Uint8ClampedArray {
  const { g, n } = img;
  const px = new Uint8ClampedArray(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    let v = g[i] + (o.gradient ? ((i % n) / n - 0.5) * o.gradient : 0) + (o.noise ? gauss() * o.noise : 0);
    if (o.invert) v = 255 - v;
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = Math.max(0, Math.min(255, v));
    px[i * 4 + 3] = o.alpha && Math.abs(g[i] - 235) < 1 ? 0 : 255;
  }
  return px;
}

const decodes = (img: Gray, text: string, o?: Parameters<typeof toRgba>[1]) => decodeQr(toRgba(img, o), img.n, img.n)?.data === text;

// ---- 1) reference example -----------------------------------------------------------------------
const expected = '32,91,11,120,209,114,220,77,67,64,236,17,236,17,236,17,196,35,39,119,235,215,231,226,93,23';
check(encodeQrCodewords('HELLO WORLD', 'M', 1).join(',') === expected, 'HELLO WORLD 1-M codewords');
console.log('1. reference example checked');

// ---- 2) Reed-Solomon ----------------------------------------------------------------------------
for (const [text, ecl, parity] of [['HELLO WORLD', 'M', 10], ['Hi', 'L', 7], ['Hi', 'H', 17], ['x'.repeat(10), 'Q', 13]] as Array<[string, EncoderEcl, number]>) {
  const original = encodeQrCodewords(text, ecl, 1);
  for (let errors = 0; errors <= Math.floor(parity / 2) + 2; errors++) {
    for (let trial = 0; trial < 100; trial++) {
      const block = original.slice();
      const hit = new Set<number>();
      while (hit.size < errors) hit.add(Math.floor(rnd() * block.length));
      for (const i of hit) block[i] ^= 1 + Math.floor(rnd() * 255);
      const result = rsCorrect(block, parity);
      const repaired = result >= 0 && block.every((v, i) => v === original[i]);
      if (errors <= Math.floor(parity / 2)) check(repaired, `RS should repair ${errors} errors (parity ${parity})`);
      else check(result === -1 || repaired, `RS must not claim a wrong repair (${errors} errors, parity ${parity})`);
    }
  }
}
console.log('2. Reed-Solomon checked');

// ---- 3) payload parser --------------------------------------------------------------------------
function bitsToBytes(bits: string): number[] {
  const padded = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0');
  const out: number[] = [];
  for (let i = 0; i < padded.length; i += 8) out.push(parseInt(padded.slice(i, i + 8), 2));
  return out;
}
const b = (value: number, len: number) => value.toString(2).padStart(len, '0');
const bytesBits = (arr: number[]) => arr.map((v) => b(v, 8)).join('');
const utf8 = (s: string) => Array.from(new TextEncoder().encode(s));

check(parsePayload(bitsToBytes('0001' + b(8, 10) + b(12, 10) + b(345, 10) + b(67, 7) + '0000'), 1)?.text === '01234567', 'numeric mode');
check(
  parsePayload(bitsToBytes('0010' + b(11, 9) + b(779, 11) + b(966, 11) + b(1116, 11) + b(1464, 11) + b(1236, 11) + b(13, 6) + '0000'), 1)?.text === 'HELLO WORLD',
  'alphanumeric mode',
);
check(parsePayload(bitsToBytes('0100' + b(utf8('नमस्ते').length, 8) + bytesBits(utf8('नमस्ते')) + '0000'), 1)?.text === 'नमस्ते', 'byte mode, UTF-8');
check(parsePayload(bitsToBytes('0111' + b(26, 8) + '0100' + b(utf8('€é').length, 8) + bytesBits(utf8('€é')) + '0000'), 1)?.text === '€é', 'ECI UTF-8 + byte mode');
check(parsePayload(bitsToBytes('0111' + b(3, 8) + '0100' + b(2, 8) + bytesBits([0xe9, 0xe8]) + '0000'), 1)?.text === 'éè', 'ECI Latin-1 + byte mode');
check(parsePayload(bitsToBytes('0100' + b(3, 8) + bytesBits([0xe9, 0x74, 0xe9]) + '0000'), 1)?.text === 'été', 'byte mode, Latin-1 fallback');
check(parsePayload(bitsToBytes('0100' + b(3, 8) + bytesBits([0xc3, 0xde, 0xb1]) + '0000'), 1)?.text === 'ﾃﾞｱ', 'byte mode, Shift-JIS half-width katakana guess');
check(parsePayload(bitsToBytes('1000' + b(2, 8) + b(0x0d9f, 13) + b(6826, 13) + '0000'), 1)?.text === '点茗', 'kanji mode');
check(parsePayload(bitsToBytes('0110' + b(5, 10)), 1) === null, 'unknown mode is rejected');
check(parsePayload(bitsToBytes('0001' + b(9, 10) + b(5, 10)), 1) === null, 'truncated data is rejected');
console.log('3. payload parser checked');

// ---- 4) round trip at full capacity ---------------------------------------------------------------
const fits = (text: string, v: number, l: EncoderEcl) => {
  try {
    encodeQr(text, { errorCorrectionLevel: l, minVersion: v, maxVersion: v });
    return true;
  } catch {
    return false;
  }
};
let images = 0;
for (let v = 1; v <= 40; v++) {
  for (const l of LEVELS) {
    const gen = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + ((i * 7 + 3) % 26))).join('');
    let lo = 1;
    let hi = 4000;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (fits(gen(mid), v, l)) lo = mid;
      else hi = mid - 1;
    }
    const text = gen(lo);
    check(decodes(render(text, l, 4, 4, v), text), `round trip v${v}-${l}`);
    images++;
  }
}
for (const t of ['Morden', 'https://www.npmjs.com/package/@serotask/ngx-qr', '0123456789', 'HELLO WORLD', 'नमस्ते दुनिया', 'Zoë – café ☕ 日本語']) {
  for (const l of LEVELS) for (let mask = -1; mask < 8; mask++) {
    const m = encodeQr(t, { errorCorrectionLevel: l, mask });
    const n = (m.size + 8) * 6;
    const g = new Float32Array(n * n).fill(235);
    for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.get(r, c)) for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) g[((r + 4) * 6 + y) * n + (c + 4) * 6 + x] = 25;
    check(decodes({ g, n }, t), `sample "${t.slice(0, 10)}" ${l} mask ${mask}`);
  }
}
console.log('4. round trip OK for', images, 'full-capacity codes + text/mask samples');

// ---- 5) image conditions ------------------------------------------------------------------------
const texts = ['Morden', 'https://serotask.dev/q?x=1', 'https://www.npmjs.com/package/@serotask/ngx-qr?utm=' + 'a'.repeat(40)];
let conditions = 0;
for (const text of texts) {
  const base = render(text, 'Q', 6);
  const cases: Array<[string, boolean]> = [];
  for (const deg of [0, 7, 15, 30, 45, 60, 90, 135, 180, 225, 270, 315]) cases.push([`rotate ${deg}`, decodes(warp(base, 520, deg), text)]);
  for (const tilt of [0.05, 0.1]) cases.push([`perspective ${tilt}`, decodes(warp(base, 520, 0, tilt), text)]);
  cases.push(['rotate 20 + tilt 0.08', decodes(warp(base, 520, 20, 0.08), text)]);
  cases.push(['blur 2', decodes(blur(base, 2), text)]);
  cases.push(['noise 25', decodes(base, text, { noise: 25 })]);
  cases.push(['uneven light', decodes(base, text, { gradient: 140 })]);
  cases.push(['inverted', decodes(base, text, { invert: true })]);
  cases.push(['transparent background', decodes(base, text, { alpha: true })]);
  for (const [name, ok] of cases) {
    check(ok, `${name} [${text.slice(0, 12)}]`);
    conditions++;
  }
}
console.log('5. image conditions checked:', conditions);

// ---- 6) errors and non-codes ----------------------------------------------------------------------
for (const bad of [() => encodeQr(''), () => encodeQr('x'.repeat(3000), { errorCorrectionLevel: 'H' })]) {
  let threw = false;
  try {
    bad();
  } catch {
    threw = true;
  }
  check(threw, 'error case should throw');
}
const blank = new Uint8ClampedArray(200 * 200 * 4).fill(255);
check(decodeQr(blank, 200, 200) === null, 'blank image has no code');
console.log('6. errors checked');

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nAll checks passed');
