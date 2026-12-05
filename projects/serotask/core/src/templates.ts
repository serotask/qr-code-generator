import { QrStyleTemplate } from './models';

/** Ready-made looks. Colors are kept dark enough on the background to stay scannable. */
export const QR_STYLE_TEMPLATES: readonly QrStyleTemplate[] = [
  {
    id: 'classic',
    name: 'Classic',
    withLogo: false,
    options: {
      dotStyle: 'square',
      eyeStyle: 'square',
      dotColor: '#111827',
      backgroundColor: '#ffffff',
    },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    withLogo: true,
    options: {
      dotStyle: 'rounded',
      eyeStyle: 'rounded',
      dotGradient: { from: '#1d4ed8', to: '#0284c7', angle: 45 },
      eyeColor: '#1e3a8a',
      backgroundColor: '#ffffff',
      frame: { style: 'label', text: 'SCAN ME', color: '#1d4ed8', textColor: '#ffffff' },
    },
  },
  {
    id: 'sunset',
    name: 'Sunset',
    withLogo: false,
    options: {
      dotStyle: 'dots',
      eyeStyle: 'circle',
      dotGradient: { from: '#c2410c', to: '#be185d', angle: 60 },
      eyeColor: '#9d174d',
      backgroundColor: '#fff7ed',
      frame: { style: 'box', color: '#ea580c' },
    },
  },
];
