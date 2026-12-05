import { useState } from 'react';
import { QR_STYLE_TEMPLATES, QrCode, QrScanner, decodeQrFile } from '@serotask/ngx-qr/react';

export function App() {
  const [text, setText] = useState('https://www.npmjs.com/package/@serotask/ngx-qr');
  const [tpl, setTpl] = useState(1);
  const [camera, setCamera] = useState(false);
  const [results, setResults] = useState<string[]>([]);

  const add = (value: string) => setResults((r) => [value, ...r].slice(0, 10));

  return (
    <main style={{ maxWidth: 560, margin: '0 auto', padding: 20, fontFamily: 'system-ui, sans-serif' }}>
      <h1>serotask · React</h1>

      <h2>Generate</h2>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} style={{ width: '100%' }} />
      <p>
        {QR_STYLE_TEMPLATES.map((t, i) => (
          <button key={t.id} onClick={() => setTpl(i)} style={{ marginRight: 8, fontWeight: i === tpl ? 700 : 400 }}>
            {t.name}
          </button>
        ))}
      </p>
      <QrCode value={text} options={{ ...QR_STYLE_TEMPLATES[tpl].options, size: 280 }} />

      <h2>Scan</h2>
      <button onClick={() => setCamera((c) => !c)}>{camera ? 'Stop camera' : 'Start camera'}</button>
      {camera && <QrScanner onScan={(r) => add(r.data)} onError={(e) => add('Camera error: ' + e.message)} />}
      <p>
        <input
          type="file"
          accept="image/*"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const r = await decodeQrFile(file);
            add(r ? r.data : 'No QR code found');
          }}
        />
      </p>
      <ul>{results.map((r, i) => <li key={i}>{r}</li>)}</ul>
    </main>
  );
}
