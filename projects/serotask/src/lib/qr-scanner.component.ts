import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { QrCameraScanner, QrInversionMode, QrScanResult } from '@serotask/ngx-qr/core';

/**
 * <sero-qr-scanner (scanned)="onScan($event)" />
 * Camera access needs HTTPS (or localhost).
 */
@Component({
  selector: 'sero-qr-scanner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sero-scanner">
      <video #video playsinline></video>
      <canvas #overlay class="sero-overlay"></canvas>
    </div>
  `,
  styles: [
    `
      :host { display: block; }
      .sero-scanner {
        position: relative; width: 100%; max-width: 480px; aspect-ratio: 4 / 3;
        background: #000; border-radius: 12px; overflow: hidden;
      }
      video, .sero-overlay {
        position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;
      }
    `,
  ],
})
export class SeroQrScannerComponent implements AfterViewInit, OnDestroy {
  private readonly zone = inject(NgZone);

  private readonly videoRef = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private readonly overlayRef = viewChild.required<ElementRef<HTMLCanvasElement>>('overlay');

  /** Start the camera automatically after the view is ready. */
  readonly autoStart = input(true);
  /** 'environment' = back camera, 'user' = front camera. */
  readonly facingMode = input<'environment' | 'user'>('environment');
  /** Use a specific camera (see QrScannerService.listCameras()). Overrides facingMode. */
  readonly deviceId = input<string | null>(null);
  /** Stop the camera after the first successful scan. */
  readonly stopOnScan = input(false);
  /** Minimum ms between decode attempts (lower = more CPU). */
  readonly scanIntervalMs = input(100);
  /** Ignore the same value if it was already emitted within this many ms. */
  readonly duplicateDelayMs = input(1500);
  readonly inversionAttempts = input<QrInversionMode>('dontInvert');
  /** Draw a box around the detected code. */
  readonly drawOutline = input(true);
  readonly outlineColor = input('#22c55e');

  readonly scanned = output<QrScanResult>();
  readonly cameraError = output<Error>();

  readonly scanning = signal(false);

  private camera: QrCameraScanner | null = null;

  constructor() {
    // keep a running scanner in sync with input changes
    effect(() => {
      const opts = this.currentOptions();
      this.camera?.update(opts);
    });
  }

  ngAfterViewInit(): void {
    this.camera = new QrCameraScanner({
      video: this.videoRef().nativeElement,
      overlay: this.overlayRef().nativeElement,
      onScan: (r) => this.zone.run(() => this.scanned.emit(r)),
      onError: (e) => this.zone.run(() => this.cameraError.emit(e)),
      onStateChange: (s) => this.zone.run(() => this.scanning.set(s)),
      ...this.currentOptions(),
    });
    if (this.autoStart()) void this.start();
  }

  ngOnDestroy(): void {
    this.stop();
  }

  async start(): Promise<void> {
    this.camera?.update(this.currentOptions());
    // the per-frame decode loop runs outside Angular so it does not trigger change detection
    await this.zone.runOutsideAngular(() => this.camera?.start());
  }

  stop(): void {
    this.camera?.stop();
  }

  private currentOptions() {
    return {
      facingMode: this.facingMode(),
      deviceId: this.deviceId(),
      stopOnScan: this.stopOnScan(),
      scanIntervalMs: this.scanIntervalMs(),
      duplicateDelayMs: this.duplicateDelayMs(),
      inversionAttempts: this.inversionAttempts(),
      drawOutline: this.drawOutline(),
      outlineColor: this.outlineColor(),
    };
  }
}
