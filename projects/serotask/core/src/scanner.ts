import { decodeQr } from './decoder';
import { QrDecodeOptions, QrScanResult } from './models';

/** Decode raw RGBA pixels (e.g. from ImageData). Works in browsers and Node. */
export function decodeQrImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: QrDecodeOptions = {},
): QrScanResult | null {
  return decodeQr(data, width, height, { inversionAttempts: options.inversionAttempts ?? 'attemptBoth', effort: options.effort });
}

function rescale(result: QrScanResult, factor: number): QrScanResult {
  const location: Record<string, unknown> = {};
  for (const [key, p] of Object.entries(result.location)) {
    location[key] = p ? { x: p.x * factor, y: p.y * factor } : p;
  }
  return { ...result, location: location as unknown as QrScanResult['location'] };
}

/**
 * Decode anything drawable on a canvas: <img>, <video>, <canvas>, ImageBitmap (browser).
 * Pass a reusable `canvas` for video loops to avoid re-allocating each frame.
 */
export function decodeQrSource(
  source: CanvasImageSource,
  width: number,
  height: number,
  options: QrDecodeOptions = {},
  canvas?: HTMLCanvasElement,
): QrScanResult | null {
  if (!width || !height) return null;

  const max = options.maxDimension ?? 1600;
  const scale = Math.min(1, max / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));

  const cvs = canvas ?? document.createElement('canvas');
  cvs.width = w;
  cvs.height = h;
  const ctx = cvs.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('serotask: canvas 2D context is not available');

  ctx.drawImage(source, 0, 0, w, h);
  const image = ctx.getImageData(0, 0, w, h);
  const result = decodeQrImageData(image.data, w, h, options);
  return result && scale !== 1 ? rescale(result, 1 / scale) : result;
}

/** Decode a File / Blob picked by the user (<input type="file">). Browser. */
export async function decodeQrFile(file: Blob, options: QrDecodeOptions = {}): Promise<QrScanResult | null> {
  const bitmap = await createImageBitmap(file);
  try {
    return decodeQrSource(bitmap, bitmap.width, bitmap.height, options);
  } finally {
    bitmap.close();
  }
}

/** Decode an image URL (must be same-origin or CORS-enabled). Browser. */
export async function decodeQrImageUrl(url: string, options: QrDecodeOptions = {}): Promise<QrScanResult | null> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('serotask: image failed to load'));
    i.src = url;
  });
  return decodeQrSource(img, img.naturalWidth, img.naturalHeight, options);
}

/** Available cameras. Labels are empty until camera permission has been granted. */
export async function listQrCameras(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'videoinput');
}
