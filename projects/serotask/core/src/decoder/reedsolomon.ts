import { GF_EXP, gfDiv, gfMul } from '../gf';

/** Evaluate a polynomial given low-order-first coefficients. */
function evalLow(poly: number[], x: number): number {
  let result = 0;
  for (let i = poly.length - 1; i >= 0; i--) result = gfMul(result, x) ^ poly[i];
  return result;
}

function syndromes(block: number[], count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const root = GF_EXP[i];
    let s = 0;
    for (const c of block) s = gfMul(s, root) ^ c;
    out.push(s);
  }
  return out;
}

/**
 * Correct a Reed-Solomon block in place (data codewords followed by `parity` error correction codewords).
 * Berlekamp-Massey for the error locator, Chien search for the positions, Forney for the values.
 * @returns the number of corrected codewords, or -1 if the block cannot be repaired.
 */
export function rsCorrect(block: number[], parity: number): number {
  const synd = syndromes(block, parity);
  if (synd.every((s) => s === 0)) return 0;

  // --- Berlekamp-Massey -------------------------------------------------
  let locator = [1];
  let previous = [1];
  let degree = 0;
  let shift = 1;
  let lastDiscrepancy = 1;
  for (let k = 0; k < parity; k++) {
    let d = synd[k];
    for (let i = 1; i <= degree; i++) d ^= gfMul(locator[i] ?? 0, synd[k - i]);
    if (d === 0) {
      shift++;
      continue;
    }
    const snapshot = locator.slice();
    const factor = gfDiv(d, lastDiscrepancy);
    while (locator.length < previous.length + shift) locator.push(0);
    for (let i = 0; i < previous.length; i++) locator[i + shift] ^= gfMul(factor, previous[i]);
    if (2 * degree <= k) {
      degree = k + 1 - degree;
      previous = snapshot;
      lastDiscrepancy = d;
      shift = 1;
    } else {
      shift++;
    }
  }
  while (locator.length > degree + 1 && locator[locator.length - 1] === 0) locator.pop();
  if (locator.length !== degree + 1 || degree * 2 > parity) return -1;

  // --- Chien search: error at index j has locator root alpha^-(n-1-j) ----------
  const n = block.length;
  const positions: number[] = [];
  for (let j = 0; j < n; j++) {
    const power = n - 1 - j;
    if (evalLow(locator, GF_EXP[(255 - (power % 255)) % 255]) === 0) positions.push(j);
  }
  if (positions.length !== degree) return -1;

  // --- Forney: magnitudes ---------------------------------------------------
  const omega: number[] = new Array(parity).fill(0);
  for (let i = 0; i < parity; i++) {
    for (let j = 0; j < locator.length && i - j >= 0; j++) omega[i] ^= gfMul(locator[j], synd[i - j]);
  }
  // formal derivative of the locator: only odd-degree terms survive in characteristic 2
  const derivative: number[] = new Array(Math.max(1, locator.length - 1)).fill(0);
  for (let i = 1; i < locator.length; i += 2) derivative[i - 1] = locator[i];

  for (const j of positions) {
    const power = (n - 1 - j) % 255;
    const x = GF_EXP[power];
    const xInv = GF_EXP[(255 - power) % 255];
    const denominator = evalLow(derivative, xInv);
    if (denominator === 0) return -1;
    block[j] ^= gfMul(x, gfDiv(evalLow(omega, xInv), denominator));
  }

  return syndromes(block, parity).every((s) => s === 0) ? positions.length : -1;
}

