import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  SeroQrScannerComponent,
  SeroStyledQrComponent,
  QR_STYLE_TEMPLATES,
  QrDotStyle,
  QrEyeStyle,
  QrFrameStyle,
  QrScannerService,
  QrStyleOptions,
  QrStyleTemplate,
  QrStyledService,
  QrScanResult,
} from '@serotask/ngx-qr';

type Tab = 'generate' | 'camera' | 'image';
type LogoMode = 'none' | 'sero' | 'custom';
interface Choice<T> { id: T; label: string; icon?: string }
interface ScanItem { text: string; time: string }

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [SeroStyledQrComponent, SeroQrScannerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="top">
      <div class="brand">
        <img class="logo" src="logo.png" alt="serotask logo" />
        <div>
          <strong>serotask</strong>
          <span>Angular QR toolkit · generate &amp; scan</span>
        </div>
      </div>
      <button class="npm" (click)="copy('npm i @serotask/ngx-qr')" title="Copy">
        <code>npm i @serotask/ngx-qr</code><span>{{ copied() === 'npm i @serotask/ngx-qr' ? 'Copied' : 'Copy' }}</span>
      </button>
    </header>

    <main class="wrap">
      <nav class="seg">
        <button [class.on]="tab() === 'generate'" (click)="tab.set('generate')">Generate</button>
        <button [class.on]="tab() === 'camera'" (click)="tab.set('camera')">Scan · Camera</button>
        <button [class.on]="tab() === 'image'" (click)="tab.set('image')">Scan · Image</button>
      </nav>

      @if (tab() === 'generate') {
        <div class="grid">
          <!-- ───────────── Preview ───────────── -->
          <aside class="preview card">
            <div class="stage">
              <sero-styled-qr [value]="text()" [options]="options()"
                              (rendered)="onRendered($event)" (failed)="error.set($event.message)" />
            </div>

            <div class="status" [class.ok]="verify() === 'ok'" [class.bad]="verify() === 'fail'">
              @switch (verify()) {
                @case ('ok') { ✓ Scan test passed — readable by the serotask scanner }
                @case ('fail') { ⚠ Could not read this design — raise contrast or shrink the logo }
                @default { Checking scannability… }
              }
            </div>

            <div class="actions">
              <button class="primary" (click)="downloadPng()">Download PNG</button>
              <button (click)="downloadSvg()">Download SVG</button>
            </div>
          </aside>

          <!-- ───────────── Controls ───────────── -->
          <div class="controls">
            <section class="card">
              <h3><i>1</i> Content</h3>
              <textarea rows="2" placeholder="https://your-link.com or any text"
                        [value]="text()" (input)="text.set($any($event.target).value)"></textarea>
            </section>

            <section class="card">
              <h3><i>2</i> Template <small>one-click looks</small></h3>
              <div class="tpls">
                @for (t of templates; track t.id) {
                  <button class="tpl" [class.on]="template() === t.id" (click)="applyTemplate(t)">
                    <sero-styled-qr value="serotask" [options]="t.preview" />
                    <span>{{ t.tpl.name }}</span>
                  </button>
                }
              </div>
            </section>

            <section class="card">
              <h3><i>3</i> Pattern</h3>
              <div class="chips">
                @for (o of dotChoices; track o.id) {
                  <button class="chip" [class.on]="dotStyle() === o.id" (click)="dotStyle.set(o.id)">
                    <b>{{ o.icon }}</b>{{ o.label }}
                  </button>
                }
              </div>
            </section>

            <section class="card">
              <h3><i>4</i> Eyes</h3>
              <div class="chips">
                @for (o of eyeChoices; track o.id) {
                  <button class="chip" [class.on]="eyeStyle() === o.id" (click)="eyeStyle.set(o.id)">
                    <b>{{ o.icon }}</b>{{ o.label }}
                  </button>
                }
              </div>
              <label class="inline">
                <input type="checkbox" [checked]="eyeSame()" (change)="eyeSame.set($any($event.target).checked)" />
                Eyes use the pattern color
              </label>
              @if (!eyeSame()) {
                <label class="color">Eye color
                  <input type="color" [value]="eyeColor()" (input)="eyeColor.set($any($event.target).value)" />
                </label>
              }
            </section>

            <section class="card">
              <h3><i>5</i> Colors</h3>
              <div class="swatches">
                @for (p of palettes; track p.name) {
                  <button class="sw" [title]="p.name" (click)="applyPalette(p)"
                          [style.background]="'linear-gradient(135deg,' + p.a + ',' + p.b + ')'"></button>
                }
              </div>
              <div class="row">
                <label class="color">Color 1
                  <input type="color" [value]="colorA()" (input)="colorA.set($any($event.target).value)" />
                </label>
                <label class="color">Color 2
                  <input type="color" [value]="colorB()" [disabled]="!useGradient()"
                         (input)="colorB.set($any($event.target).value)" />
                </label>
                <label class="color">Background
                  <input type="color" [value]="bg()" (input)="bg.set($any($event.target).value)" />
                </label>
              </div>
              <label class="inline">
                <input type="checkbox" [checked]="useGradient()" (change)="useGradient.set($any($event.target).checked)" />
                Gradient
              </label>
            </section>

            <section class="card">
              <h3><i>6</i> Frame</h3>
              <div class="chips">
                @for (o of frameChoices; track o.id) {
                  <button class="chip" [class.on]="frameStyle() === o.id" (click)="frameStyle.set(o.id)">
                    <b>{{ o.icon }}</b>{{ o.label }}
                  </button>
                }
              </div>
              @if (frameStyle() !== 'none') {
                <div class="row">
                  <label class="color">Frame color
                    <input type="color" [value]="frameColor()" (input)="frameColor.set($any($event.target).value)" />
                  </label>
                  @if (frameStyle() === 'label') {
                    <label class="grow">Label text
                      <input type="text" maxlength="18" [value]="frameText()"
                             (input)="frameText.set($any($event.target).value)" />
                    </label>
                  }
                </div>
              }
            </section>

            <section class="card">
              <h3><i>7</i> Logo</h3>
              <div class="chips">
                <button class="chip" [class.on]="logoMode() === 'none'" (click)="logoMode.set('none')"><b>∅</b>None</button>
                <button class="chip" [class.on]="logoMode() === 'sero'" (click)="logoMode.set('sero')">
                  <img class="mini" src="logo.png" alt="" />serotask
                </button>
                <button class="chip" [class.on]="logoMode() === 'custom'" (click)="pickLogo.click()"><b>⇪</b>Upload</button>
                <input #pickLogo type="file" accept="image/*" hidden (change)="onLogoFile($event)" />
              </div>
              @if (logoMode() !== 'none') {
                <label class="range">Logo size {{ logoSize() }}%
                  <input type="range" min="12" max="28" [value]="logoSize()"
                         (input)="logoSize.set(+$any($event.target).value)" />
                </label>
              }
            </section>
          </div>
        </div>
      }

      @if (tab() === 'camera') {
        <section class="card scan">
          <h3>Scan with camera</h3>
          <div class="actions left">
            <button class="primary" (click)="cameraOn.set(!cameraOn())">{{ cameraOn() ? 'Stop camera' : 'Start camera' }}</button>
          </div>
          @if (cameraOn()) {
            <sero-qr-scanner (scanned)="onScan($event)" (cameraError)="onCameraError($event)" />
          } @else {
            <p class="muted">Camera needs HTTPS or localhost. Point it at any QR code.</p>
          }
        </section>
      }

      @if (tab() === 'image') {
        <section class="card scan">
          <h3>Scan from image</h3>
          <div class="drop" [class.over]="dragging()"
               (dragover)="$event.preventDefault(); dragging.set(true)" (dragleave)="dragging.set(false)"
               (drop)="onDrop($event)">
            <p>Drop an image here</p>
            <button (click)="pickImage.click()">Choose file</button>
            <input #pickImage type="file" accept="image/*" hidden (change)="onFile($event)" />
          </div>
        </section>
      }

      @if (error()) {
        <p class="error">{{ error() }}</p>
      }

      @if (tab() !== 'generate') {
        <section class="card results">
          <h3>Results</h3>
          @if (results().length === 0) {
            <p class="muted">Nothing scanned yet.</p>
          }
          @for (r of results(); track $index) {
            <div class="res">
              <div>
                <div class="txt">{{ r.text }}</div>
                <small>{{ r.time }}</small>
              </div>
              <div class="act">
                @if (isUrl(r.text)) {
                  <a [href]="r.text" target="_blank" rel="noopener noreferrer">Open</a>
                }
                <button (click)="copy(r.text)">{{ copied() === r.text ? 'Copied' : 'Copy' }}</button>
              </div>
            </div>
          }
        </section>
      }

      <footer>
        serotask · QR toolkit for Angular, React &amp; Next.js
      </footer>
    </main>
  `,
  styles: [
    `
      :host { display: block; }
      .top { max-width: 1100px; margin: 0 auto; padding: 18px 20px 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .brand { display: flex; align-items: center; gap: 12px; }
      .logo { width: 48px; height: 48px; border-radius: 14px; background: #fff; box-shadow: 0 4px 14px rgb(29 78 216 / .2); }
      .brand strong { display: block; font-size: 20px; letter-spacing: -.02em; }
      .brand span { font-size: 13px; color: var(--muted); }
      .npm { display: flex; gap: 10px; align-items: center; background: #0f172a; color: #e2e8f0; border: 0; border-radius: 10px; padding: 9px 12px; cursor: pointer; }
      .npm code { font-size: 13px; }
      .npm span { font-size: 11px; background: #1e293b; padding: 2px 8px; border-radius: 6px; }

      .wrap { max-width: 1100px; margin: 0 auto; padding: 16px 20px 40px; }
      .seg { display: inline-flex; background: #e2e8f0; padding: 4px; border-radius: 12px; margin-bottom: 16px; }
      .seg button { border: 0; background: transparent; padding: 8px 16px; border-radius: 9px; font-weight: 600; color: var(--muted); cursor: pointer; }
      .seg button.on { background: #fff; color: var(--brand); box-shadow: 0 1px 4px rgb(0 0 0 / .1); }

      .card { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 16px; box-shadow: 0 1px 2px rgb(15 23 42 / .04); }
      .card h3 { margin: 0 0 12px; font-size: 15px; display: flex; align-items: center; gap: 8px; }
      .card h3 i { font-style: normal; width: 22px; height: 22px; border-radius: 7px; background: linear-gradient(135deg, var(--brand), var(--brand-2)); color: #fff; font-size: 12px; display: grid; place-items: center; }
      .card h3 small { margin-left: auto; color: var(--muted); font-weight: 400; }

      .grid { display: grid; grid-template-columns: 380px 1fr; gap: 16px; align-items: start; }
      .preview { position: sticky; top: 12px; text-align: center; }
      .stage { display: grid; place-items: center; min-height: 360px; background: repeating-conic-gradient(#f8fafc 0% 25%, #fff 0% 50%) 50% / 20px 20px; border-radius: 12px; padding: 16px; }
      .status { margin: 12px 0; font-size: 13px; padding: 8px 10px; border-radius: 10px; background: #f1f5f9; color: var(--muted); }
      .status.ok { background: #dcfce7; color: #166534; }
      .status.bad { background: #fee2e2; color: #991b1b; }
      .controls { display: grid; gap: 12px; }

      .actions { display: flex; gap: 8px; justify-content: center; }
      .actions.left { justify-content: flex-start; margin-bottom: 12px; }
      button { font: inherit; }
      .actions button, .res button, .drop button { padding: 9px 14px; border-radius: 10px; border: 1px solid var(--line); background: #fff; cursor: pointer; font-weight: 600; }
      .actions button.primary { background: linear-gradient(135deg, var(--brand), var(--brand-2)); color: #fff; border: 0; }

      textarea, input[type=text] { width: 100%; border: 1px solid var(--line); border-radius: 10px; padding: 10px; font: inherit; resize: vertical; }
      .tpls { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
      .tpl { border: 2px solid var(--line); background: #fff; border-radius: 12px; padding: 8px; cursor: pointer; display: grid; gap: 6px; justify-items: center; font-weight: 600; }
      .tpl.on { border-color: var(--brand); background: #eff6ff; }
      .chips { display: flex; flex-wrap: wrap; gap: 8px; }
      .chip { display: inline-flex; align-items: center; gap: 8px; border: 1px solid var(--line); background: #fff; border-radius: 10px; padding: 8px 12px; cursor: pointer; font-weight: 600; }
      .chip b { font-size: 16px; line-height: 1; }
      .chip.on { border-color: var(--brand); background: #eff6ff; color: var(--brand); }
      .mini { width: 18px; height: 18px; border-radius: 5px; }
      .row { display: flex; gap: 16px; flex-wrap: wrap; align-items: flex-end; margin-top: 12px; }
      .grow { flex: 1; min-width: 140px; }
      label { font-size: 13px; color: var(--muted); display: grid; gap: 4px; }
      label.inline { display: flex; align-items: center; gap: 8px; margin-top: 12px; }
      label.color input { width: 56px; height: 34px; padding: 0; border: 1px solid var(--line); border-radius: 8px; background: #fff; }
      label.range { margin-top: 12px; }
      .swatches { display: flex; gap: 8px; }
      .sw { width: 36px; height: 36px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px var(--line); cursor: pointer; }

      .scan { max-width: 560px; }
      .muted { color: var(--muted); }
      .drop { border: 2px dashed #cbd5e1; border-radius: 14px; padding: 32px; text-align: center; background: #f8fafc; }
      .drop.over { border-color: var(--brand); background: #eff6ff; }
      .results { margin-top: 16px; max-width: 560px; }
      .res { display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); }
      .res .txt { word-break: break-all; font-weight: 600; }
      .res small { color: var(--muted); }
      .res .act { display: flex; gap: 8px; align-items: center; }
      .res a { color: var(--brand); font-weight: 600; text-decoration: none; }
      .error { color: #b91c1c; background: #fee2e2; border-radius: 10px; padding: 10px 12px; }
      footer { margin-top: 28px; text-align: center; color: var(--muted); font-size: 13px; }
      footer a { color: var(--brand); }

      @media (max-width: 900px) {
        .grid { grid-template-columns: 1fr; }
        .preview { position: static; }
      }
    `,
  ],
})
export class DemoComponent {
  private readonly styled = inject(QrStyledService);
  private readonly scanner = inject(QrScannerService);

  readonly tab = signal<Tab>('generate');

  // ----- content & style state -----
  readonly text = signal('https://www.npmjs.com/package/@serotask/ngx-qr');
  readonly template = signal('ocean');
  readonly dotStyle = signal<QrDotStyle>('rounded');
  readonly eyeStyle = signal<QrEyeStyle>('rounded');
  readonly eyeSame = signal(false);
  readonly eyeColor = signal('#1e3a8a');
  readonly colorA = signal('#1d4ed8');
  readonly colorB = signal('#0284c7');
  readonly useGradient = signal(true);
  readonly bg = signal('#ffffff');
  readonly frameStyle = signal<QrFrameStyle>('label');
  readonly frameText = signal('SCAN ME');
  readonly frameColor = signal('#1d4ed8');
  readonly logoMode = signal<LogoMode>('sero');
  readonly customLogo = signal('');
  readonly logoSize = signal(22);

  // ----- scanning state -----
  readonly cameraOn = signal(false);
  readonly dragging = signal(false);
  readonly results = signal<ScanItem[]>([]);
  readonly error = signal('');
  readonly copied = signal('');
  readonly verify = signal<'idle' | 'ok' | 'fail'>('idle');
  private verifyRun = 0;

  // ----- choices -----
  readonly dotChoices: Choice<QrDotStyle>[] = [
    { id: 'square', label: 'Square', icon: '■' },
    { id: 'rounded', label: 'Rounded', icon: '▢' },
    { id: 'dots', label: 'Dots', icon: '●' },
  ];
  readonly eyeChoices: Choice<QrEyeStyle>[] = [
    { id: 'square', label: 'Square', icon: '◼' },
    { id: 'rounded', label: 'Rounded', icon: '▣' },
    { id: 'circle', label: 'Circle', icon: '◉' },
  ];
  readonly frameChoices: Choice<QrFrameStyle>[] = [
    { id: 'none', label: 'None', icon: '∅' },
    { id: 'box', label: 'Box', icon: '▭' },
    { id: 'label', label: 'Label', icon: '▤' },
  ];
  readonly palettes = [
    { name: 'Ink', a: '#111827', b: '#374151' },
    { name: 'Ocean', a: '#1d4ed8', b: '#0284c7' },
    { name: 'Sunset', a: '#c2410c', b: '#be185d' },
    { name: 'Forest', a: '#166534', b: '#0f766e' },
  ];
  readonly templates = QR_STYLE_TEMPLATES.map((tpl) => ({
    tpl,
    id: tpl.id,
    preview: { ...tpl.options, size: 96, margin: 1 } as QrStyleOptions,
  }));

  readonly options = computed<QrStyleOptions>(() => {
    const mode = this.logoMode();
    const src = mode === 'sero' ? 'logo.png' : mode === 'custom' ? this.customLogo() : '';
    const frame = this.frameStyle();
    return {
      size: 320,
      margin: 2,
      errorCorrectionLevel: 'Q',
      dotStyle: this.dotStyle(),
      dotColor: this.colorA(),
      dotGradient: this.useGradient() ? { from: this.colorA(), to: this.colorB(), angle: 45 } : undefined,
      eyeStyle: this.eyeStyle(),
      eyeColor: this.eyeSame() ? undefined : this.eyeColor(),
      backgroundColor: this.bg(),
      logo: src ? { src, size: this.logoSize() / 100 } : undefined,
      frame:
        frame === 'none'
          ? undefined
          : { style: frame, color: this.frameColor(), text: this.frameText() || 'SCAN ME', textColor: '#ffffff' },
    };
  });

  // ----- generate actions -----
  applyTemplate(t: { tpl: QrStyleTemplate }): void {
    const { options: o, id, withLogo } = t.tpl;
    this.template.set(id);
    this.dotStyle.set(o.dotStyle ?? 'square');
    this.eyeStyle.set(o.eyeStyle ?? 'square');
    this.useGradient.set(!!o.dotGradient);
    this.colorA.set(o.dotGradient?.from ?? o.dotColor ?? '#111827');
    this.colorB.set(o.dotGradient?.to ?? '#0284c7');
    this.eyeSame.set(!o.eyeColor);
    this.eyeColor.set(o.eyeColor ?? this.colorA());
    this.bg.set(o.backgroundColor ?? '#ffffff');
    this.frameStyle.set(o.frame?.style ?? 'none');
    this.frameText.set(o.frame?.text ?? 'SCAN ME');
    this.frameColor.set(o.frame?.color ?? '#1d4ed8');
    if (this.logoMode() !== 'custom' || withLogo) this.logoMode.set(withLogo ? 'sero' : 'none');
  }

  applyPalette(p: { a: string; b: string }): void {
    this.colorA.set(p.a);
    this.colorB.set(p.b);
    this.useGradient.set(true);
  }

  onLogoFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const fr = new FileReader();
    fr.onload = () => {
      this.customLogo.set(fr.result as string);
      this.logoMode.set('custom');
    };
    fr.readAsDataURL(file);
  }

  async onRendered(svg: string): Promise<void> {
    const run = ++this.verifyRun;
    this.verify.set('idle');
    try {
      const png = await this.styled.svgToPngBlob(svg, 2);
      const res = await this.scanner.decodeFile(png);
      if (run === this.verifyRun) this.verify.set(res?.data === this.text() ? 'ok' : 'fail');
    } catch {
      if (run === this.verifyRun) this.verify.set('fail');
    }
  }

  downloadPng(): void {
    this.styled.downloadPng(this.text(), 'serotask-qr.png', this.options(), 3).catch((e) => this.error.set(e.message));
  }

  downloadSvg(): void {
    this.styled.downloadSvg(this.text(), 'serotask-qr.svg', this.options()).catch((e) => this.error.set(e.message));
  }

  // ----- scan actions -----
  onScan(result: QrScanResult): void {
    this.error.set('');
    const item = { text: result.data, time: new Date().toLocaleTimeString() };
    this.results.update((list) => [item, ...list].slice(0, 20));
  }

  onCameraError(e: Error): void {
    this.cameraOn.set(false);
    this.error.set(`Camera error: ${e.message}`);
  }

  onFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) void this.decode(file);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) void this.decode(file);
  }

  private async decode(file: File): Promise<void> {
    try {
      const result = await this.scanner.decodeFile(file);
      if (result) this.onScan(result);
      else this.error.set('No QR code found in this image.');
    } catch (e) {
      this.error.set((e as Error).message);
    }
  }

  isUrl(s: string): boolean {
    return /^https?:\/\//i.test(s);
  }

  async copy(value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.copied.set(value);
      setTimeout(() => this.copied.set(''), 1500);
    } catch {
      this.error.set('Copy failed');
    }
  }
}
