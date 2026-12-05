# serotask workspace

One npm package, `@serotask/ngx-qr`, for Angular, React, Next.js and plain JS. **No third-party runtime dependencies**
(original QR encoder + decoder).

    projects/serotask/          the package
      src/                          Angular entry   (@serotask/ngx-qr)
      react/                        React/Next entry (@serotask/ngx-qr/react)
      core/                         framework-free   (@serotask/ngx-qr/core)
        encoder/                own QR encoder (spec-based)
        decoder/                own QR decoder
    projects/demo/                  Angular demo app
    examples/react-vite/            React demo
    examples/nextjs/                Next.js (App Router) demo

## Run the Angular demo

    npm install
    npm start                       # http://localhost:4200

## Verify encoder + decoder

    npm test                        # reference example, full-capacity round trips, error correction, rotation/blur/noise

## Build / pack / publish

    npm run build:lib               # dist/serotask  (also re-adds "use client" to the React entry)
    npm run pack:lib                # dist/serotask/serotask-ngx-qr-0.0.1.tgz
    npm login && npm run publish:lib

First time: create a free npm user/org named `serotask` (scope of `@serotask/ngx-qr`).

## Run the React / Next.js examples

    npm run pack:lib
    cd examples/react-vite && npm install && npm run dev
    cd examples/nextjs     && npm install && npm run dev

The examples install the packed `.tgz` (not a symlink) so they behave exactly like a real npm install.
After changing the library: `npm run pack:lib`, then `npm install` again in the example.
