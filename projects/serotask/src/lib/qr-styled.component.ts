import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { QrStyleOptions, renderStyledQrSvg, svgToDataUrl } from '@serotask/ngx-qr/core';

/**
 * <sero-styled-qr value="https://example.com" [options]="{ dotStyle: 'dots', eyeStyle: 'circle' }" />
 */
@Component({
  selector: 'sero-styled-qr',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (src()) { <img [src]="src()" [alt]="alt()" /> }`,
  styles: [`:host { display: inline-block; line-height: 0; } img { display: block; max-width: 100%; height: auto; }`],
})
export class SeroStyledQrComponent {
  private readonly sanitizer = inject(DomSanitizer);
  private runId = 0;

  readonly value = input.required<string>();
  readonly options = input<QrStyleOptions>({});
  readonly alt = input('QR code');

  /** Emits the SVG markup after every (re)render. */
  readonly rendered = output<string>();
  readonly failed = output<Error>();

  protected readonly src = signal<SafeUrl | ''>('');

  constructor() {
    effect(() => {
      const text = this.value();
      const opts = this.options();
      const id = ++this.runId;
      if (!text) {
        this.src.set('');
        return;
      }
      renderStyledQrSvg(text, opts)
        .then((svg) => {
          if (id !== this.runId) return;
          // SVG is generated here (all user strings escaped) and shown through <img>, so no script can run.
          this.src.set(this.sanitizer.bypassSecurityTrustUrl(svgToDataUrl(svg)));
          this.rendered.emit(svg);
        })
        .catch((e) => {
          if (id === this.runId) this.failed.emit(e as Error);
        });
    });
  }
}
