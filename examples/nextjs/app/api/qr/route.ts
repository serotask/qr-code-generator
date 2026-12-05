import { renderStyledQrSvg } from '@serotask/ngx-qr/core';

// GET /api/qr?text=hello  ->  styled QR as an SVG image, generated on the server
export async function GET(req: Request) {
  const text = new URL(req.url).searchParams.get('text') ?? 'hello';
  const svg = await renderStyledQrSvg(text.slice(0, 500), {
    dotStyle: 'rounded',
    eyeStyle: 'rounded',
    dotGradient: { from: '#1d4ed8', to: '#0284c7' },
    size: 440,
  });
  return new Response(svg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=3600' } });
}
