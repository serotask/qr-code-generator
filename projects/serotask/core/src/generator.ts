import { encodeQr } from './encoder';
import { QrGenerateOptions } from './models';

const DEFAULTS: Required<QrGenerateOptions> = {
  width: 256,
  margin: 2,
  errorCorrectionLevel: 'M',
  darkColor: '#000000',
  lightColor: '#ffffff',
};

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function build(text: string, options: QrGenerateOptions) {
  const o = { ...DEFAULTS, ...options };
  const matrix = encodeQr(text, { errorCorrectionLevel: o.errorCorrectionLevel });
  return { o, matrix, total: matrix.size + o.margin * 2 };
}

/** Horizontal runs of dark modules: [row, startCol, length]. */
function runs(size: number, get: (r: number, c: number) => boolean): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  for (let r = 0; r < size; r++) {
    let start = -1;
    for (let c = 0; c <= size; c++) {
      const on = c < size && get(r, c);
      if (on && start < 0) start = c;
      if (!on && start >= 0) {
        out.push([r, start, c - start]);
        start = -1;
      }
    }
  }
  return out;
}

/** Plain QR as SVG markup (browser and Node). */
export async function qrToSvg(text: string, options: QrGenerateOptions = {}): Promise<string> {
  const { o, matrix, total } = build(text, options);
  const d = runs(matrix.size, matrix.get)
    .map(([r, c, len]) => `M${c + o.margin} ${r + o.margin}h${len}v1h-${len}z`)
    .join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${o.width}" height="${o.width}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">` +
    `<rect width="${total}" height="${total}" fill="${esc(o.lightColor)}"/>` +
    `<path d="${d}" fill="${esc(o.darkColor)}"/></svg>`
  );
}

/** Draw a plain QR onto an existing canvas (browser). The canvas is resized to `width` x `width`. */
export async function qrToCanvas(canvas: HTMLCanvasElement, text: string, options: QrGenerateOptions = {}): Promise<void> {
  const { o, matrix, total } = build(text, options);
  canvas.width = o.width;
  canvas.height = o.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('serotask: canvas 2D context is not available');
  const s = o.width / total;
  ctx.fillStyle = o.lightColor;
  ctx.fillRect(0, 0, o.width, o.width);
  ctx.fillStyle = o.darkColor;
  for (const [r, c, len] of runs(matrix.size, matrix.get)) {
    const x0 = Math.round((c + o.margin) * s);
    const x1 = Math.round((c + o.margin + len) * s);
    const y0 = Math.round((r + o.margin) * s);
    const y1 = Math.round((r + o.margin + 1) * s);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
}

/** Plain QR as a PNG data URL (browser). On the server use qrToSvg. */
export async function qrToDataUrl(text: string, options: QrGenerateOptions = {}): Promise<string> {
  const canvas = document.createElement('canvas');
  await qrToCanvas(canvas, text, options);
  return canvas.toDataURL('image/png');
}

/** Plain QR as a PNG Blob (browser). */
export async function qrToBlob(text: string, options: QrGenerateOptions = {}): Promise<Blob> {
  const canvas = document.createElement('canvas');
  await qrToCanvas(canvas, text, options);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('serotask: PNG export failed'))), 'image/png'),
  );
}
