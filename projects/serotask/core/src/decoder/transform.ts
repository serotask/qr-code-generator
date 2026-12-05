import type { BitImage } from './binarize';

/** 8 coefficients [a b c d e f g h] of x = (a u + b v + c) / (g u + h v + 1), y = (d u + e v + f) / (g u + h v + 1). */
export type Homography = number[];
export type Pt = [number, number];

/**
 * Solve the homography that maps points `from` (module space) to `to` (image space).
 * Exact for four points, least-squares for more.
 */
export function solveHomography(from: Pt[], to: Pt[]): Homography | null {
  const rows: number[][] = [];
  for (let i = 0; i < from.length; i++) {
    const [u, v] = from[i];
    const [x, y] = to[i];
    rows.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
    rows.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  }
  let m: number[][];
  if (rows.length === 8) {
    m = rows;
  } else {
    // normal equations A^T A p = A^T b
    m = Array.from({ length: 8 }, () => new Array<number>(9).fill(0));
    for (const row of rows) for (let i = 0; i < 8; i++) for (let j = 0; j < 9; j++) m[i][j] += row[i] * row[j];
  }
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-10) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const f = m[r][col] / m[col][col];
      if (f === 0) continue;
      for (let c = col; c < 9; c++) m[r][c] -= f * m[col][c];
    }
  }
  return m.map((row, i) => row[8] / row[i]);
}

export function mapPoint(h: Homography, u: number, v: number): Pt {
  const w = h[6] * u + h[7] * v + 1;
  return [(h[0] * u + h[1] * v + h[2]) / w, (h[3] * u + h[4] * v + h[5]) / w];
}

const ALIGNMENT = [
  [1, 1, 1, 1, 1],
  [1, 0, 0, 0, 1],
  [1, 0, 1, 0, 1],
  [1, 0, 0, 0, 1],
  [1, 1, 1, 1, 1],
];

/**
 * Look for the bottom-right alignment pattern near where `approx` (a rough module->image mapping) predicts it.
 * Returns its centre in pixels, or null if nothing convincing is found.
 */
export function findAlignmentPattern(img: BitImage, approx: Homography, dim: number): Pt | null {
  const { width: w, height: h, data } = img;
  const cu = dim - 6.5;
  const [ex, ey] = mapPoint(approx, cu, cu);
  const [x1, y1] = mapPoint(approx, cu + 1, cu);
  const [x2, y2] = mapPoint(approx, cu, cu + 1);
  const vx: Pt = [x1 - ex, y1 - ey];
  const vy: Pt = [x2 - ex, y2 - ey];
  const moduleSize = (Math.hypot(...vx) + Math.hypot(...vy)) / 2;
  if (!(moduleSize > 0.8)) return null;

  const score = (px: number, py: number): number => {
    let ok = 0;
    for (let j = -2; j <= 2; j++) {
      for (let i = -2; i <= 2; i++) {
        const x = Math.floor(px + i * vx[0] + j * vy[0]);
        const y = Math.floor(py + i * vx[1] + j * vy[1]);
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        if (data[y * w + x] === ALIGNMENT[j + 2][i + 2]) ok++;
      }
    }
    return ok / 25;
  };

  const radius = moduleSize * Math.max(3, dim / 12);
  let step = Math.max(1, moduleSize / 3);
  let best: { x: number; y: number; s: number } | null = null;
  for (let dy = -radius; dy <= radius; dy += step) {
    for (let dx = -radius; dx <= radius; dx += step) {
      const s = score(ex + dx, ey + dy);
      const closer = best ? Math.hypot(dx, dy) < Math.hypot(best.x - ex, best.y - ey) : true;
      if (!best || s > best.s || (s === best.s && closer)) best = { x: ex + dx, y: ey + dy, s };
    }
  }
  if (!best) return null;
  // refine around the best coarse position
  let cur: { x: number; y: number; s: number } = best;
  for (let round = 0; round < 2; round++) {
    const originX = cur.x;
    const originY = cur.y;
    step /= 3;
    for (let dy = -step * 3; dy <= step * 3; dy += step) {
      for (let dx = -step * 3; dx <= step * 3; dx += step) {
        const s = score(originX + dx, originY + dy);
        if (s > cur.s) cur = { x: originX + dx, y: originY + dy, s };
      }
    }
  }
  return cur.s >= 0.88 ? [cur.x, cur.y] : null;
}

/**
 * Gray-level variant of the alignment search: every candidate position is scored by how well the 25 modules of the
 * pattern separate into the expected dark ring/centre and light inner ring, with a threshold calibrated on the spot.
 * Slower than the binary version but copes with uneven light and blur.
 */
export function findAlignmentPatternGray(luma: Uint8Array, width: number, height: number, approx: Homography, cu: number, cv: number, searchModules = 6): Pt | null {
  const [ex, ey] = mapPoint(approx, cu, cv);
  const [x1, y1] = mapPoint(approx, cu + 1, cv);
  const [x2, y2] = mapPoint(approx, cu, cv + 1);
  const vx: Pt = [x1 - ex, y1 - ey];
  const vy: Pt = [x2 - ex, y2 - ey];
  const moduleSize = (Math.hypot(...vx) + Math.hypot(...vy)) / 2;
  if (!(moduleSize > 1.2)) return null;

  const dark: number[] = [];
  const light: number[] = [];
  const at = (px: number, py: number, i: number, j: number): number => {
    const x = Math.floor(px + i * vx[0] + j * vy[0]);
    const y = Math.floor(py + i * vx[1] + j * vy[1]);
    return x < 0 || y < 0 || x >= width || y >= height ? -1 : luma[y * width + x];
  };
  const score = (px: number, py: number): number => {
    dark.length = 0;
    light.length = 0;
    for (let j = -2; j <= 2; j++) {
      for (let i = -2; i <= 2; i++) {
        let sum = 0;
        let n = 0;
        for (const [du, dv] of [[0, 0], [-0.25, 0], [0.25, 0], [0, -0.25], [0, 0.25]]) {
          const v = at(px, py, i + du, j + dv);
          if (v >= 0) {
            sum += v;
            n++;
          }
        }
        if (n === 0) return -1;
        (Math.max(Math.abs(i), Math.abs(j)) === 1 ? light : dark).push(sum / n);
      }
    }
    const meanDark = dark.reduce((a, b) => a + b, 0) / dark.length;
    const meanLight = light.reduce((a, b) => a + b, 0) / light.length;
    const contrast = meanLight - meanDark;
    if (contrast < 25) return 0;
    const threshold = (meanDark + meanLight) / 2;
    let ok = 0;
    for (const v of dark) if (v < threshold) ok++;
    for (const v of light) if (v >= threshold) ok++;
    return ok / 25 + Math.min(contrast, 200) / 20000; // contrast only breaks ties
  };

  const radius = moduleSize * searchModules;
  let step = Math.max(1, moduleSize / 3);
  let best = { x: ex, y: ey, s: -1 };
  for (let dy = -radius; dy <= radius; dy += step) {
    for (let dx = -radius; dx <= radius; dx += step) {
      const s = score(ex + dx, ey + dy);
      const closer = Math.hypot(dx, dy) < Math.hypot(best.x - ex, best.y - ey);
      if (s > best.s || (s === best.s && closer)) best = { x: ex + dx, y: ey + dy, s };
    }
  }
  let cur = best;
  for (let round = 0; round < 2; round++) {
    const ox = cur.x;
    const oy = cur.y;
    step /= 3;
    for (let dy = -step * 3; dy <= step * 3; dy += step) {
      for (let dx = -step * 3; dx <= step * 3; dx += step) {
        const s = score(ox + dx, oy + dy);
        if (s > cur.s) cur = { x: ox + dx, y: oy + dy, s };
      }
    }
  }
  return cur.s >= 0.9 ? [cur.x, cur.y] : null;
}
