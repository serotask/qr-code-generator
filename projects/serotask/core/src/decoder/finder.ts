import type { BitImage } from './binarize';

/** A finder pattern (the big 1:1:3:1:1 square in three corners of a QR code). */
export interface FinderCandidate {
  /** Centre in pixel coordinates (pixel i covers [i, i+1)). */
  x: number;
  y: number;
  /** Estimated module size in pixels. */
  size: number;
  /** How many scan lines confirmed it. */
  count: number;
}

const TOLERANCE = 0.62;

function ratioOk(counts: number[]): boolean {
  let total = 0;
  for (const c of counts) {
    if (c === 0) return false;
    total += c;
  }
  const module = total / 7;
  if (module < 1) return false;
  const slack = module * TOLERANCE;
  return (
    Math.abs(counts[0] - module) < slack &&
    Math.abs(counts[1] - module) < slack &&
    Math.abs(counts[2] - 3 * module) < 3 * slack &&
    Math.abs(counts[3] - module) < slack &&
    Math.abs(counts[4] - module) < slack
  );
}

/**
 * Walk from (x, y) - which must lie in the dark centre of a candidate - along (dx, dy) in both directions and measure
 * the five runs dark-light-dark-light-dark. Returns the refined centre along that axis and the total length.
 */
function measure(img: BitImage, x: number, y: number, dx: number, dy: number): { center: number; total: number } | null {
  const { width: w, height: h, data } = img;
  const inside = (t: number) => {
    const px = x + dx * t;
    const py = y + dy * t;
    return px >= 0 && py >= 0 && px < w && py < h;
  };
  const at = (t: number) => data[(y + dy * t) * w + (x + dx * t)];

  const counts = [0, 0, 0, 0, 0];
  let t = 0;
  while (inside(t) && at(t) === 1) {
    counts[2]++;
    t--;
  }
  if (!inside(t)) return null;
  while (inside(t) && at(t) === 0) {
    counts[1]++;
    t--;
  }
  if (!inside(t)) return null;
  while (inside(t) && at(t) === 1) {
    counts[0]++;
    t--;
  }
  const centreBefore = counts[2];

  t = 1;
  while (inside(t) && at(t) === 1) {
    counts[2]++;
    t++;
  }
  if (!inside(t)) return null;
  while (inside(t) && at(t) === 0) {
    counts[3]++;
    t++;
  }
  if (!inside(t)) return null;
  while (inside(t) && at(t) === 1) {
    counts[4]++;
    t++;
  }
  if (!ratioOk(counts)) return null;

  const centreAfter = counts[2] - centreBefore; // dark modules at offsets 1..n
  const base = dx !== 0 ? x : y;
  const center = base + (2 - centreBefore + centreAfter) / 2;
  return { center, total: counts[0] + counts[1] + counts[2] + counts[3] + counts[4] };
}

function addCandidate(list: FinderCandidate[], x: number, y: number, size: number): void {
  for (const c of list) {
    const limit = Math.max(c.size, size);
    if (Math.hypot(c.x - x, c.y - y) < limit * 2 && Math.abs(c.size - size) < limit * 0.5) {
      const n = c.count;
      c.x = (c.x * n + x) / (n + 1);
      c.y = (c.y * n + y) / (n + 1);
      c.size = (c.size * n + size) / (n + 1);
      c.count = n + 1;
      return;
    }
  }
  list.push({ x, y, size, count: 1 });
}

/** Find finder-pattern candidates by scanning every row for 1:1:3:1:1 runs and confirming them vertically/horizontally. */
export function findFinderPatterns(img: BitImage): FinderCandidate[] {
  const { width: w, height: h, data } = img;
  const runLen = new Int32Array(w + 1);
  const runStart = new Int32Array(w + 1);
  const found: FinderCandidate[] = [];
  const five = [0, 0, 0, 0, 0];

  for (let y = 0; y < h; y++) {
    const row = y * w;
    let n = 0;
    let start = 0;
    let color = data[row];
    for (let x = 1; x <= w; x++) {
      if (x === w || data[row + x] !== color) {
        runStart[n] = start;
        runLen[n] = x - start;
        n++;
        start = x;
        if (x < w) color = data[row + x];
      }
    }
    const first = data[row];
    for (let i = 0; i + 4 < n; i++) {
      if ((first ^ (i & 1)) !== 1) continue; // the pattern starts with a dark run
      for (let k = 0; k < 5; k++) five[k] = runLen[i + k];
      if (!ratioOk(five)) continue;

      const cx = runStart[i + 2] + runLen[i + 2] / 2;
      const xi = Math.min(w - 1, Math.floor(cx));
      const vertical = measure(img, xi, y, 0, 1);
      if (!vertical) continue;
      const yi = Math.min(h - 1, Math.floor(vertical.center));
      const horizontal = measure(img, xi, yi, 1, 0);
      if (!horizontal) continue;
      addCandidate(found, horizontal.center, vertical.center, (vertical.total + horizontal.total) / 14);
    }
  }
  return found.filter((c) => c.count >= 2).sort((a, b) => b.count - a.count).slice(0, 14);
}
