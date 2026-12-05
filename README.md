# serotask workspace

[![npm](https://img.shields.io/npm/v/@serotask/ngx-qr)](https://www.npmjs.com/package/@serotask/ngx-qr)
[![license](https://img.shields.io/npm/l/@serotask/ngx-qr)](./LICENSE)

One npm package, `@serotask/ngx-qr`, for Angular, React, Next.js and plain JS. **No third-party runtime dependencies**
(original QR encoder + decoder).

**Live demo: https://serotask.github.io/qr-code-generator/**

    projects/serotask/          the package
      src/                          Angular entry   (@serotask/ngx-qr)
      react/                        React/Next entry (@serotask/ngx-qr/react)
      core/                         framework-free   (@serotask/ngx-qr/core)
        encoder/                own QR encoder (spec-based)
        decoder/                own QR decoder
    projects/demo/                  Angular demo app (the live demo above)
    examples/react-vite/            React demo
    examples/nextjs/                Next.js (App Router) demo

## Install (for users)

    npm i @serotask/ngx-qr

| You use                       | Import from              | Needs                |
| ----------------------------- | ------------------------ | -------------------- |
| Angular 19+                   | `@serotask/ngx-qr`       | `@angular/*`         |
| React 17+ / Next.js           | `@serotask/ngx-qr/react` | `react`, `react-dom` |
| Vanilla / Vue / Svelte / Node | `@serotask/ngx-qr/core`  | nothing              |

Full usage and API: [projects/serotask/README.md](projects/serotask/README.md).

## Run the Angular demo

    npm install
    npm start                       # http://localhost:4200

## Verify encoder + decoder

    npm test                        # reference example, full-capacity round trips, error correction, rotation/blur/noise

## Build / pack / publish

    npm run build:lib               # dist/serotask  (also re-adds "use client" to the React entry)
    npm run pack:lib                # dist/serotask/serotask-ngx-qr-0.0.1.tgz
    npm login && npm run publish:lib

Run these from the workspace root (not from `dist/serotask`). First time: create a free npm user/org named
`serotask` (scope of `@serotask/ngx-qr`). To release a new version, bump it first:

    cd projects/serotask && npm version patch && cd ../..
    npm run publish:lib

## Run the React / Next.js examples

    npm run pack:lib
    cd examples/react-vite && npm install && npm run dev
    cd examples/nextjs     && npm install && npm run dev

The examples install the packed `.tgz` (not a symlink) so they behave exactly like a real npm install.
After changing the library: `npm run pack:lib`, then `npm install` again in the example.

## Demo on GitHub Pages

The Angular demo is deployed automatically by `.github/workflows/deploy-demo.yml` on every push to `main`.

One-time setup:

1. Create the GitHub repo (this guide assumes `serotask/qr-code-generator`) and push this workspace to the `main` branch.
2. On GitHub open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Push (or run the workflow from the **Actions** tab). The demo goes live at
   `https://<owner>.github.io/<repo>/`, e.g. https://serotask.github.io/qr-code-generator/

The sub-path is the repo name, taken from `github.event.repository.name` in CI. To test the Pages build locally:

    npm run build:pages             # output: dist/demo/browser  (base href /qr-code-generator/)
    REPO_NAME=my-repo npm run build:pages     # different repo name (PowerShell: $env:REPO_NAME="my-repo"; npm run build:pages)
    npx serve dist/demo/browser -s

Camera scanning in the demo needs HTTPS, which GitHub Pages provides.

## Author

Built by [Satendra Rajput](https://satendra2rajput.com) · [serotask.com](https://serotask.com)

Found a bug or want a feature? [Open an issue](https://github.com/serotask/qr-code-generator/issues).

## License

MIT © Satendra Rajput
