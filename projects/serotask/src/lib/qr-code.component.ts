import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { QrErrorCorrectionLevel } from '@serotask/ngx-qr/core';
import { QrGeneratorService } from './qr-generator.service';

/**
 * <sero-qr-code [value]="'https://example.com'" [width]="256" />
 */
@Component({
  selector: 'sero-qr-code',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (dataUrl()) {
      <img [src]="dataUrl()" [attr.width]="width()" [attr.height]="width()" [alt]="alt()" />
    }
  `,
  styles: [`:host { display: inline-block; line-height: 0; } img { max-width: 100%; height: auto; }`],
})
export class SeroQrCodeComponent {
  private readonly generator = inject(QrGeneratorService);
  private runId = 0;

  readonly value = input.required<string>();
  readonly width = input(256);
  readonly margin = input(2);
  readonly errorCorrectionLevel = input<QrErrorCorrectionLevel>('M');
  readonly darkColor = input('#000000');
  readonly lightColor = input('#ffffff');
  readonly alt = input('QR code');

  /** Emits the PNG data URL every time the code is (re)generated. */
  readonly generated = output<string>();
  readonly failed = output<Error>();

  protected readonly dataUrl = signal('');

  constructor() {
    effect(() => {
      const text = this.value();
      const options = {
        width: this.width(),
        margin: this.margin(),
        errorCorrectionLevel: this.errorCorrectionLevel(),
        darkColor: this.darkColor(),
        lightColor: this.lightColor(),
      };
      const id = ++this.runId;

      if (!text) {
        this.dataUrl.set('');
        return;
      }
      this.generator
        .toDataUrl(text, options)
        .then((url) => {
          if (id !== this.runId) return;
          this.dataUrl.set(url);
          this.generated.emit(url);
        })
        .catch((e) => {
          if (id === this.runId) this.failed.emit(e as Error);
        });
    });
  }
}
