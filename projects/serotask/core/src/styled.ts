import { encodeQr } from './encoder';
import { downloadBlob, imageToDataUrl, svgToDataUrl } from './dom';
import { QrStyleOptions } from './models';

let uid = 0;

const f = (v: number): number => Math.round(v * 1000) / 1000;
const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * Renders fully customizable QR codes as SVG (and PNG) — dot pattern, eye shapes, gradient, logo, frame.
 * Framework-agnostic. SVG generation also works on the server; PNG/download helpers need a browser.
 */

/** Build the styled QR as an SVG string (browser and Node). `logo.src` may be a URL or data URL. */
export async function renderStyledQrSvg(text: string, o: QrStyleOptions = {}): Promise<string> {
  if (typeof text !== 'string' || text.length === 0) {
    throw new Error('serotask: QR text must be a non-empty string');
  }

  const logoSrc = o.logo?.src ? await imageToDataUrl(o.logo.src) : null;
  const matrix = encodeQr(text, { errorCorrectionLevel: logoSrc ? 'H' : (o.errorCorrectionLevel ?? 'M') });
  const n = matrix.size;
  const dark = (r: number, c: number) => r >= 0 && c >= 0 && r < n && c < n && !!matrix.data[r * n + c];

  const margin = o.margin ?? 2;
  const T = n + margin * 2;
  const id = `kq${++uid}`;
  const bg = o.backgroundColor ?? '#ffffff';
  const grad = o.dotGradient;
  const dotFill = grad ? `url(#${id}g)` : esc(o.dotColor ?? '#000000');
  const eyeFill = o.eyeColor ? esc(o.eyeColor) : dotFill;
  const eyeInner = o.eyeInnerColor ? esc(o.eyeInnerColor) : eyeFill;

  // Area reserved for the logo (modules under it are not drawn)
  let L = 0;
  let box: { x0: number; y0: number; x1: number; y1: number } | null = null;
  if (logoSrc) {
    L = n * clamp(o.logo?.size ?? 0.22, 0.1, 0.3);
    const half = L / 2 + (o.logo?.padding ?? 0.6);
    box = { x0: T / 2 - half, y0: T / 2 - half, x1: T / 2 + half, y1: T / 2 + half };
  }
  const cleared = (r: number, c: number) => {
    if (!box) return false;
    const cx = margin + c + 0.5;
    const cy = margin + r + 0.5;
    return cx > box.x0 && cx < box.x1 && cy > box.y0 && cy < box.y1;
  };
  const on = (r: number, c: number) => dark(r, c) && !cleared(r, c);
  const isEye = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);

  // Data modules -> one path
  const style = o.dotStyle ?? 'square';
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!on(r, c) || isEye(r, c)) continue;
      const x = margin + c;
      const y = margin + r;
      if (style === 'dots' && !matrix.isFunction(r, c)) {
        const rad = 0.5; // touching dots: smaller radii break decoders on dense codes
        d += `M${f(x + 0.5 - rad)} ${f(y + 0.5)}a${rad} ${rad} 0 1 0 ${rad * 2} 0a${rad} ${rad} 0 1 0 ${-rad * 2} 0Z`;
      } else if (style === 'rounded') {
        d += roundedModule(x, y, on(r - 1, c), on(r, c + 1), on(r + 1, c), on(r, c - 1));
      } else {
        d += `M${x} ${y}h1v1h-1Z`;
      }
    }
  }

  // Eyes
  const eyeStyle = o.eyeStyle ?? 'square';
  const eye = (r0: number, c0: number): string => {
    const x = margin + c0;
    const y = margin + r0;
    if (eyeStyle === 'circle') {
      return (
        `<circle cx="${x + 3.5}" cy="${y + 3.5}" r="3" fill="none" stroke="${eyeFill}" stroke-width="1"/>` +
        `<circle cx="${x + 3.5}" cy="${y + 3.5}" r="1.5" fill="${eyeInner}"/>`
      );
    }
    const ring = eyeStyle === 'rounded' ? 1.8 : 0;
    const core = eyeStyle === 'rounded' ? 0.9 : 0;
    return (
      `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="${ring}" fill="none" stroke="${eyeFill}" stroke-width="1"/>` +
      `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${core}" fill="${eyeInner}"/>`
    );
  };

  const parts: string[] = [];
  if (grad) {
    const a = ((grad.angle ?? 45) * Math.PI) / 180;
    const dx = (Math.cos(a) * T) / 2;
    const dy = (Math.sin(a) * T) / 2;
    parts.push(
      `<defs><linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="${f(T / 2 - dx)}" y1="${f(T / 2 - dy)}" x2="${f(T / 2 + dx)}" y2="${f(T / 2 + dy)}">` +
        `<stop offset="0" stop-color="${esc(grad.from)}"/><stop offset="1" stop-color="${esc(grad.to)}"/></linearGradient></defs>`,
    );
  }
  if (bg !== 'transparent') parts.push(`<rect width="${T}" height="${T}" fill="${esc(bg)}"/>`);
  parts.push(`<path d="${d}" fill="${dotFill}"/>`);
  parts.push(eye(0, 0), eye(0, n - 7), eye(n - 7, 0));

  if (logoSrc && box) {
    const cx = T / 2;
    const size = box.x1 - box.x0;
    const circle = o.logo?.shape === 'circle';
    const plate = esc(o.logo?.backgroundColor ?? (bg === 'transparent' ? '#ffffff' : bg));
    parts.push(
      `<defs><clipPath id="${id}l">` +
        (circle
          ? `<circle cx="${cx}" cy="${cx}" r="${f(L / 2)}"/>`
          : `<rect x="${f(cx - L / 2)}" y="${f(cx - L / 2)}" width="${f(L)}" height="${f(L)}" rx="${f(L * 0.2)}"/>`) +
        `</clipPath></defs>` +
        (circle
          ? `<circle cx="${cx}" cy="${cx}" r="${f(size / 2)}" fill="${plate}"/>`
          : `<rect x="${f(box.x0)}" y="${f(box.y0)}" width="${f(size)}" height="${f(size)}" rx="${f(size * 0.22)}" fill="${plate}"/>`) +
        `<image href="${esc(logoSrc)}" x="${f(cx - L / 2)}" y="${f(cx - L / 2)}" width="${f(L)}" height="${f(L)}" ` +
        `preserveAspectRatio="xMidYMid meet" clip-path="url(#${id}l)"/>`,
    );
  }
  const inner = parts.join('');

  // Frame
  const px = o.size ?? 320;
  const NS = 'xmlns="http://www.w3.org/2000/svg"';
  const frame = o.frame && o.frame.style !== 'none' ? o.frame : null;
  if (!frame) {
    return `<svg ${NS} width="${px}" height="${px}" viewBox="0 0 ${T} ${T}">${inner}</svg>`;
  }
  const pad = T * 0.07;
  // keep the label bar slim: tall frames make some decoders fail on dense codes
  const labelH = frame.style === 'label' ? T * 0.1 : 0;
  const W = T + pad * 2;
  const H = W + labelH;
  const labelText = frame.text ?? 'SCAN ME';
  const fontSize = Math.min((pad + labelH) * 0.45, (W * 0.9) / Math.max(1, labelText.length * 0.62));
  const label = labelH
    ? `<text x="${f(W / 2)}" y="${f(pad + T + (pad + labelH) / 2)}" text-anchor="middle" dominant-baseline="central" ` +
      `font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${f(fontSize)}" letter-spacing="${f(fontSize * 0.06)}" ` +
      `fill="${esc(frame.textColor ?? '#ffffff')}">${esc(labelText)}</text>`
    : '';
  return (
    `<svg ${NS} width="${px}" height="${f((px * H) / W)}" viewBox="0 0 ${f(W)} ${f(H)}">` +
    `<defs><clipPath id="${id}c"><rect x="${f(pad)}" y="${f(pad)}" width="${T}" height="${T}" rx="${f(pad * 0.7)}"/></clipPath></defs>` +
    `<rect width="${f(W)}" height="${f(H)}" rx="${f(pad * 1.4)}" fill="${esc(frame.color ?? '#111827')}"/>` +
    `<g clip-path="url(#${id}c)"><svg x="${f(pad)}" y="${f(pad)}" width="${T}" height="${T}" viewBox="0 0 ${T} ${T}">${inner}</svg></g>` +
    label +
    `</svg>`
  );
}

/** Rasterize an SVG string (from toSvg) to PNG. */
export async function svgToPngBlob(svg: string, scale = 2): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('serotask: SVG render failed'));
      i.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('serotask: canvas 2D context is not available');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('serotask: PNG export failed'))), 'image/png'),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function styledQrToPngBlob(text: string, options: QrStyleOptions = {}, scale = 2): Promise<Blob> {
  return svgToPngBlob(await renderStyledQrSvg(text, options), scale);
}

export async function downloadStyledQrPng(text: string, filename = 'qrcode.png', options: QrStyleOptions = {}, scale = 3): Promise<void> {
  downloadBlob(await styledQrToPngBlob(text, options, scale), filename);
}

export async function downloadStyledQrSvg(text: string, filename = 'qrcode.svg', options: QrStyleOptions = {}): Promise<void> {
  const svg = await renderStyledQrSvg(text, options);
  downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), filename);
}

/** Rounded corner only where a module has no neighbour on both adjoining sides. */
function roundedModule(x: number, y: number, top: boolean, right: boolean, bottom: boolean, left: boolean): string {
  const r = 0.5;
  const tl = !top && !left ? r : 0;
  const tr = !top && !right ? r : 0;
  const br = !bottom && !right ? r : 0;
  const bl = !bottom && !left ? r : 0;
  return (
    `M${x + tl} ${y}H${x + 1 - tr}` +
    (tr ? `A${tr} ${tr} 0 0 1 ${x + 1} ${y + tr}` : '') +
    `V${y + 1 - br}` +
    (br ? `A${br} ${br} 0 0 1 ${x + 1 - br} ${y + 1}` : '') +
    `H${x + bl}` +
    (bl ? `A${bl} ${bl} 0 0 1 ${x} ${y + 1 - bl}` : '') +
    `V${y + tl}` +
    (tl ? `A${tl} ${tl} 0 0 1 ${x + tl} ${y}` : '') +
    'Z'
  );
}

/** `data:image/svg+xml` URL of a styled QR (handy for <img src>). */
export async function styledQrToDataUrl(text: string, options: QrStyleOptions = {}): Promise<string> {
  return svgToDataUrl(await renderStyledQrSvg(text, options));
}
