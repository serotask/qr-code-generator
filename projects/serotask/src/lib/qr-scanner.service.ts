import { Injectable } from '@angular/core';
import {
  QrDecodeOptions,
  QrScanResult,
  decodeQrFile,
  decodeQrImageData,
  decodeQrImageUrl,
  decodeQrSource,
  listQrCameras,
} from '@serotask/ngx-qr/core';

@Injectable({ providedIn: 'root' })
export class QrScannerService {
  /** Decode raw RGBA pixels (e.g. from ImageData). */
  decodeImageData(data: Uint8ClampedArray, width: number, height: number, options: QrDecodeOptions = {}): QrScanResult | null {
    return decodeQrImageData(data, width, height, options);
  }

  /** Decode anything drawable on a canvas: <img>, <video>, <canvas>, ImageBitmap. */
  decodeSource(
    source: CanvasImageSource,
    width: number,
    height: number,
    options: QrDecodeOptions = {},
    canvas?: HTMLCanvasElement,
  ): QrScanResult | null {
    return decodeQrSource(source, width, height, options, canvas);
  }

  /** Decode a File / Blob picked by the user (<input type="file">). */
  decodeFile(file: Blob, options: QrDecodeOptions = {}): Promise<QrScanResult | null> {
    return decodeQrFile(file, options);
  }

  /** Decode an image URL (same-origin or CORS-enabled). */
  decodeImageUrl(url: string, options: QrDecodeOptions = {}): Promise<QrScanResult | null> {
    return decodeQrImageUrl(url, options);
  }

  /** Available cameras. Labels are empty until camera permission has been granted. */
  listCameras(): Promise<MediaDeviceInfo[]> {
    return listQrCameras();
  }
}
