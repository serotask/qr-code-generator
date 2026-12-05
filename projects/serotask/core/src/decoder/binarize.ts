/** Grayscale conversion and thresholding. 1 = dark. */

export interface BitImage {
  width: number;
  height: number;
  data: Uint8Array;
}

/** RGBA -> 8-bit luma. Transparent pixels are treated as white. */
export function toLuma(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    const luma = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    const alpha = rgba[p + 3];
    out[i] = alpha === 255 ? luma : ((luma * alpha + 255 * (255 - alpha)) / 255) | 0;
  }
  return out;
}

/**
 * Local-mean thresholding with an integral image: a pixel is dark when it is darker than
 * (1 - ratio) times the mean of the window around it. Copes with uneven lighting.
 */
export function adaptiveBinarize(luma: Uint8Array, width: number, height: number, windowSize: number, ratio: number): BitImage {
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    for (let x = 0; x < width; x++) {
      rowSum += luma[y * width + x];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + rowSum;
    }
  }
  const half = Math.max(1, windowSize >> 1);
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(height - 1, y + half);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(width - 1, x + half);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum = integral[(y1 + 1) * stride + x1 + 1] - integral[y0 * stride + x1 + 1] - integral[(y1 + 1) * stride + x0] + integral[y0 * stride + x0];
      data[y * width + x] = luma[y * width + x] * area < sum * (1 - ratio) ? 1 : 0;
    }
  }
  return { width, height, data };
}

/** Global Otsu threshold. */
export function otsuBinarize(luma: Uint8Array, width: number, height: number): BitImage {
  const hist = new Float64Array(256);
  for (let i = 0; i < luma.length; i++) hist[luma[i]]++;
  const total = luma.length;
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];
  let sumBack = 0;
  let weightBack = 0;
  let best = 0;
  let bestVar = -1;
  for (let t = 0; t < 256; t++) {
    weightBack += hist[t];
    if (weightBack === 0) continue;
    const weightFore = total - weightBack;
    if (weightFore === 0) break;
    sumBack += t * hist[t];
    const diff = sumBack / weightBack - (sumAll - sumBack) / weightFore;
    const between = weightBack * weightFore * diff * diff;
    if (between > bestVar) {
      bestVar = between;
      best = t;
    }
  }
  const data = new Uint8Array(width * height);
  for (let i = 0; i < data.length; i++) data[i] = luma[i] <= best ? 1 : 0;
  return { width, height, data };
}

export function invertImage(img: BitImage): BitImage {
  const data = new Uint8Array(img.data.length);
  for (let i = 0; i < data.length; i++) data[i] = img.data[i] ^ 1;
  return { width: img.width, height: img.height, data };
}
