import { QrInversionMode, QrScanResult } from './models';
import { decodeQrSource } from './scanner';

export interface QrCameraScannerOptions {
  /** The <video> element that will show the camera stream. */
  video: HTMLVideoElement;
  /** Optional <canvas> layered over the video; a box is drawn around detected codes. */
  overlay?: HTMLCanvasElement | null;
  onScan: (result: QrScanResult) => void;
  onError?: (error: Error) => void;
  onStateChange?: (scanning: boolean) => void;
  /** 'environment' = back camera (default), 'user' = front camera. */
  facingMode?: 'environment' | 'user';
  /** Specific camera (see listQrCameras()); overrides facingMode. */
  deviceId?: string | null;
  /** Stop the camera after the first successful scan. */
  stopOnScan?: boolean;
  /** Minimum ms between decode attempts (default 100). */
  scanIntervalMs?: number;
  /** Ignore the same value if emitted within this many ms (default 1500). */
  duplicateDelayMs?: number;
  /** Default 'dontInvert' (faster for live video). */
  inversionAttempts?: QrInversionMode;
  /** Draw a box around the detected code (default true). */
  drawOutline?: boolean;
  outlineColor?: string;
}

/**
 * Framework-agnostic camera scanner. The Angular and React components are thin wrappers around this class,
 * and you can use it directly in plain JS / Vue / Svelte.
 */
export class QrCameraScanner {
  private stream: MediaStream | null = null;
  private rafId = 0;
  private lastScanAt = 0;
  private lastValue = '';
  private lastEmitAt = 0;
  private starting = false;
  private work: HTMLCanvasElement | null = null;

  constructor(private opts: QrCameraScannerOptions) {}

  get scanning(): boolean {
    return this.stream !== null;
  }

  /** Change options while running (callbacks, interval, colors, ...). */
  update(partial: Partial<QrCameraScannerOptions>): void {
    this.opts = { ...this.opts, ...partial };
  }

  async start(): Promise<void> {
    if (this.stream || this.starting) return;
    this.starting = true;
    const o = this.opts;
    try {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera API not available (use HTTPS or localhost)');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: o.deviceId ? { deviceId: { exact: o.deviceId } } : { facingMode: { ideal: o.facingMode ?? 'environment' } },
      });
      // stop() may have been called while the permission prompt was open
      if (!this.starting) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      o.video.muted = true;
      o.video.setAttribute('playsinline', 'true');
      o.video.srcObject = stream;
      await o.video.play();
      this.work = document.createElement('canvas');
      this.opts.onStateChange?.(true);
      this.rafId = requestAnimationFrame(this.tick);
    } catch (e) {
      this.stop();
      this.opts.onError?.(e as Error);
    } finally {
      this.starting = false;
    }
  }

  stop(): void {
    const wasRunning = this.stream !== null;
    this.starting = false;
    cancelAnimationFrame(this.rafId);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.opts.video.srcObject = null;
    const c = this.opts.overlay;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    if (wasRunning) this.opts.onStateChange?.(false);
  }

  private readonly tick = (): void => {
    if (!this.stream) return;
    this.rafId = requestAnimationFrame(this.tick);

    const o = this.opts;
    const now = performance.now();
    if (now - this.lastScanAt < (o.scanIntervalMs ?? 100)) return;
    this.lastScanAt = now;

    const video = o.video;
    if (video.readyState < video.HAVE_ENOUGH_DATA || !video.videoWidth) return;

    const result = decodeQrSource(
      video,
      video.videoWidth,
      video.videoHeight,
      { inversionAttempts: o.inversionAttempts ?? 'dontInvert', effort: 'fast' },
      this.work ?? undefined,
    );

    if (o.drawOutline !== false) this.paint(result);
    if (!result) return;

    const duplicate = result.data === this.lastValue && now - this.lastEmitAt < (o.duplicateDelayMs ?? 1500);
    if (duplicate) return;
    this.lastValue = result.data;
    this.lastEmitAt = now;

    o.onScan(result);
    if (o.stopOnScan) this.stop();
  };

  private paint(result: QrScanResult | null): void {
    const canvas = this.opts.overlay;
    const video = this.opts.video;
    if (!canvas) return;
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!result) return;

    const l = result.location;
    ctx.lineWidth = Math.max(3, canvas.width / 150);
    ctx.strokeStyle = this.opts.outlineColor ?? '#22c55e';
    ctx.beginPath();
    ctx.moveTo(l.topLeftCorner.x, l.topLeftCorner.y);
    ctx.lineTo(l.topRightCorner.x, l.topRightCorner.y);
    ctx.lineTo(l.bottomRightCorner.x, l.bottomRightCorner.y);
    ctx.lineTo(l.bottomLeftCorner.x, l.bottomLeftCorner.y);
    ctx.closePath();
    ctx.stroke();
  }
}
