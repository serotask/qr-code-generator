import { Injectable } from '@angular/core';
import {
  QrGenerateOptions,
  downloadBlob,
  qrToBlob,
  qrToCanvas,
  qrToDataUrl,
  qrToSvg,
} from '@serotask/ngx-qr/core';

/** Plain (unstyled) QR generation. For custom looks use QrStyledService. */
@Injectable({ providedIn: 'root' })
export class QrGeneratorService {
  /** PNG data URL, e.g. for <img [src]>. */
  toDataUrl(text: string, options: QrGenerateOptions = {}): Promise<string> {
    return qrToDataUrl(text, options);
  }

  /** SVG markup string. */
  toSvg(text: string, options: QrGenerateOptions = {}): Promise<string> {
    return qrToSvg(text, options);
  }

  /** Draw directly onto an existing canvas. */
  toCanvas(canvas: HTMLCanvasElement, text: string, options: QrGenerateOptions = {}): Promise<void> {
    return qrToCanvas(canvas, text, options);
  }

  /** PNG as Blob. */
  toBlob(text: string, options: QrGenerateOptions = {}): Promise<Blob> {
    return qrToBlob(text, options);
  }

  /** Triggers a PNG download in the browser. */
  async downloadPng(text: string, filename = 'qrcode.png', options: QrGenerateOptions = {}): Promise<void> {
    downloadBlob(await qrToBlob(text, options), filename);
  }

  /** Triggers an SVG download in the browser. */
  async downloadSvg(text: string, filename = 'qrcode.svg', options: QrGenerateOptions = {}): Promise<void> {
    downloadBlob(new Blob([await qrToSvg(text, options)], { type: 'image/svg+xml' }), filename);
  }
}
