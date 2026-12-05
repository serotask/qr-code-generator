import { Injectable } from '@angular/core';
import {
  QrStyleOptions,
  downloadStyledQrPng,
  downloadStyledQrSvg,
  imageToDataUrl,
  renderStyledQrSvg,
  styledQrToDataUrl,
  styledQrToPngBlob,
  svgToPngBlob,
} from '@serotask/ngx-qr/core';

/** Styled QR (pattern, eyes, gradient, logo, frame). */
@Injectable({ providedIn: 'root' })
export class QrStyledService {
  toSvg(text: string, options: QrStyleOptions = {}): Promise<string> {
    return renderStyledQrSvg(text, options);
  }

  toDataUrl(text: string, options: QrStyleOptions = {}): Promise<string> {
    return styledQrToDataUrl(text, options);
  }

  svgToPngBlob(svg: string, scale = 2): Promise<Blob> {
    return svgToPngBlob(svg, scale);
  }

  toPngBlob(text: string, options: QrStyleOptions = {}, scale = 2): Promise<Blob> {
    return styledQrToPngBlob(text, options, scale);
  }

  downloadPng(text: string, filename = 'qrcode.png', options: QrStyleOptions = {}, scale = 3): Promise<void> {
    return downloadStyledQrPng(text, filename, options, scale);
  }

  downloadSvg(text: string, filename = 'qrcode.svg', options: QrStyleOptions = {}): Promise<void> {
    return downloadStyledQrSvg(text, filename, options);
  }

  imageToDataUrl(src: string): Promise<string> {
    return imageToDataUrl(src);
  }
}
