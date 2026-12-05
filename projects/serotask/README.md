# @serotask/ngx-qr

QR toolkit for **Angular, React, Next.js** and plain JavaScript — generate styled QR codes (pattern, eyes, gradient,
logo, frame) and scan from the camera or from images.

**Zero dependencies.** The QR encoder and the scanner are both original code inside the package.

**Live demo:** https://serotask.github.io/qr-code-generator/

```bash
npm i @serotask/ngx-qr
```

| You use                       | Import from              | Needs                |
| ----------------------------- | ------------------------ | -------------------- |
| Angular 19+                   | `@serotask/ngx-qr`       | `@angular/*`         |
| React 17+ / Next.js           | `@serotask/ngx-qr/react` | `react`, `react-dom` |
| Vanilla / Vue / Svelte / Node | `@serotask/ngx-qr/core`  | nothing              |

The package is ESM-only. Camera scanning needs HTTPS (or `localhost`).

## Angular

```ts
import {
  SeroStyledQrComponent,
  SeroQrScannerComponent,
  QR_STYLE_TEMPLATES,
} from "@serotask/ngx-qr";

@Component({
  standalone: true,
  imports: [SeroStyledQrComponent, SeroQrScannerComponent],
  template: `
    <sero-styled-qr value="https://example.com" [options]="opts" />
    <sero-qr-scanner (scanned)="onScan($event)" />
  `,
})
export class Demo {
  opts = { ...QR_STYLE_TEMPLATES[1].options, size: 280 }; // Classic | Ocean | Sunset
  onScan(r: QrScanResult) {
    console.log(r.data);
  }
}
```

Also available: `<sero-qr-code>` (plain QR), `QrGeneratorService`, `QrStyledService`, `QrScannerService`.

## React

```tsx
import { QrCode, QrScanner, QR_STYLE_TEMPLATES } from "@serotask/ngx-qr/react";

export function Demo() {
  return (
    <>
      <QrCode
        value="https://example.com"
        options={{ ...QR_STYLE_TEMPLATES[1].options, size: 280 }}
      />
      <QrScanner onScan={(r) => console.log(r.data)} />
    </>
  );
}
```

Hook: `const { src, svg, error } = useStyledQr(value, options)`.

## Next.js (App Router)

The React entry already carries `'use client'`, so you can import it from a Client Component:

```tsx
// app/QrDemo.tsx
"use client";
import { QrCode, QrScanner } from "@serotask/ngx-qr/react";
```

Server-side SVG (route handler / server action) — import from `/core`:

```ts
// app/api/qr/route.ts
import { renderStyledQrSvg } from "@serotask/ngx-qr/core";

export async function GET(req: Request) {
  const text = new URL(req.url).searchParams.get("text") ?? "hello";
  const svg = await renderStyledQrSvg(text, {
    dotStyle: "rounded",
    eyeStyle: "rounded",
  });
  return new Response(svg, { headers: { "content-type": "image/svg+xml" } });
}
```

(SVG generation works on the server. PNG export, downloads, camera and image scanning are browser-only.)

## Vanilla JS / any framework

```ts
import {
  renderStyledQrSvg,
  decodeQrFile,
  QrCameraScanner,
} from "@serotask/ngx-qr/core";

img.src =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(await renderStyledQrSvg("hello"));
const result = await decodeQrFile(fileInput.files[0]);
new QrCameraScanner({
  video,
  overlay,
  onScan: (r) => console.log(r.data),
}).start();
```

## Style options

```ts
const options: QrStyleOptions = {
  dotStyle: "rounded", // 'square' | 'rounded' | 'dots'
  eyeStyle: "circle", // 'square' | 'rounded' | 'circle'
  dotGradient: { from: "#1d4ed8", to: "#0284c7" }, // or dotColor
  eyeColor: "#1e3a8a",
  backgroundColor: "#ffffff",
  logo: { src: "/logo.png", size: 0.22 }, // error correction is raised to H automatically
  frame: { style: "label", text: "SCAN ME", color: "#1d4ed8" }, // 'none' | 'box' | 'label'
};
```

Scanning copes with rotation, blur, noise, uneven light, inverted and mirrored codes, and moderate perspective
(roughly up to 30° of tilt). Extreme angles, heavily curved surfaces and tiny modules (under ~2 px) can still fail.

Keep strong contrast between dots and background. Dense codes with a logo, dots and a label frame are the
hardest to read — scan-test your design (`decodeQrFile`) before shipping.

## API (core)

`renderStyledQrSvg`, `styledQrToDataUrl`, `styledQrToPngBlob`, `svgToPngBlob`, `downloadStyledQrPng/Svg`,
`encodeQr` (raw QR matrix, versions 1-40, L/M/Q/H, numeric / alphanumeric / UTF-8 byte),
`qrToDataUrl`, `qrToSvg`, `qrToCanvas`, `qrToBlob`, `decodeQrImageData`, `decodeQrSource`, `decodeQrFile`,
`decodeQrImageUrl`, `decodeQr` (raw RGBA pixels), `listQrCameras`, `QrCameraScanner`, `QR_STYLE_TEMPLATES`.

## Author

Built by [Satendra Rajput](https://satendra2rajput.com) · [serotask.com](https://serotask.com)

Found a bug or want a feature? [Open an issue](https://github.com/serotask/qr-code-generator/issues).

## License

MIT © Satendra Rajput
