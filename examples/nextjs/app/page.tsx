import { QrDemo } from './QrDemo';

// Server Component: renders the client component and the server-generated SVG below it.
export default function Page() {
  return (
    <main style={{ maxWidth: 560, margin: '0 auto', padding: 20 }}>
      <h1>serotask · Next.js</h1>
      <QrDemo />
      <h2>Generated on the server</h2>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/api/qr?text=Hello%20from%20the%20server" alt="Server-side QR" width={220} height={220} />
    </main>
  );
}
