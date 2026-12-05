'use client';

import { useState } from 'react';
import { QR_STYLE_TEMPLATES, QrCode, QrScanner } from '@serotask/ngx-qr/react';

export function QrDemo() {
  const [text, setText] = useState('https://www.npmjs.com/package/@serotask/ngx-qr');
  const [camera, setCamera] = useState(false);
  const [last, setLast] = useState('');

  return (
    <section>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} style={{ width: '100%' }} />
      <QrCode value={text} options={{ ...QR_STYLE_TEMPLATES[1].options, size: 280 }} />
      <p>
        <button onClick={() => setCamera((c) => !c)}>{camera ? 'Stop camera' : 'Scan with camera'}</button>
      </p>
      {camera && <QrScanner onScan={(r) => setLast(r.data)} />}
      {last && <p>Scanned: <b>{last}</b></p>}
    </section>
  );
}
