/** Turns the corrected data codewords of a QR symbol into text (numeric / alphanumeric / byte / kanji / ECI). */

const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

const COUNT_BITS = {
  numeric: [10, 12, 14],
  alphanumeric: [9, 11, 13],
  byte: [8, 16, 16],
  kanji: [8, 10, 12],
};

/** ECI designators we know how to decode, mapped to TextDecoder labels. */
const ECI_LABELS: Record<number, string> = {
  1: 'iso-8859-1', 2: 'iso-8859-1', 3: 'iso-8859-1', 4: 'iso-8859-2', 5: 'iso-8859-3', 6: 'iso-8859-4',
  7: 'iso-8859-5', 8: 'iso-8859-6', 9: 'iso-8859-7', 10: 'iso-8859-8', 11: 'iso-8859-9', 13: 'iso-8859-11',
  15: 'iso-8859-13', 16: 'iso-8859-14', 17: 'iso-8859-15', 18: 'iso-8859-16', 20: 'shift_jis', 21: 'windows-1250',
  22: 'windows-1251', 23: 'windows-1252', 24: 'windows-1256', 25: 'utf-16be', 26: 'utf-8', 27: 'us-ascii',
  28: 'big5', 29: 'gb18030', 30: 'euc-kr',
};

export interface Payload {
  text: string;
  /** Raw bytes of the message (ASCII for numeric/alphanumeric, original bytes for byte/kanji mode). */
  bytes: number[];
}

class BitReader {
  private pos = 0;
  constructor(private readonly data: number[]) {}

  get remaining(): number {
    return this.data.length * 8 - this.pos;
  }

  read(count: number): number {
    let value = 0;
    for (let i = 0; i < count; i++) {
      value = (value << 1) | ((this.data[this.pos >>> 3] >>> (7 - (this.pos & 7))) & 1);
      this.pos++;
    }
    return value;
  }
}

function decodeText(bytes: number[], eci: number | null): string {
  const raw = Uint8Array.from(bytes);
  if (eci !== null && ECI_LABELS[eci]) {
    try {
      return new TextDecoder(ECI_LABELS[eci]).decode(raw);
    } catch {
      /* unsupported label: fall through */
    }
  }
  if (eci === null || eci === 26) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(raw);
    } catch {
      /* not valid UTF-8 */
    }
    if (eci === null) {
      // Japanese QR codes often carry Shift-JIS bytes without an ECI header; plain Latin-1 text rarely forms valid Shift-JIS
      try {
        const sjis = new TextDecoder('shift_jis', { fatal: true }).decode(raw);
        if (/[^\x00-\x7f]/.test(sjis)) return sjis;
      } catch {
        /* not Shift-JIS either: fall back to Latin-1 below */
      }
    }
  }
  let out = '';
  for (const b of bytes) out += String.fromCharCode(b);
  return out;
}

export function parsePayload(data: number[], version: number): Payload | null {
  const tier = version <= 9 ? 0 : version <= 26 ? 1 : 2;
  const reader = new BitReader(data);
  let text = '';
  const allBytes: number[] = [];
  let pending: number[] = [];
  let eci: number | null = null;

  const flush = () => {
    if (pending.length) {
      text += decodeText(pending, eci);
      allBytes.push(...pending);
      pending = [];
    }
  };

  while (reader.remaining >= 4) {
    const mode = reader.read(4);
    if (mode === 0) break; // terminator

    if (mode === 1) {
      flush();
      let count = reader.read(COUNT_BITS.numeric[tier]);
      while (count > 0) {
        const digits = Math.min(3, count);
        const bits = digits * 3 + 1;
        if (reader.remaining < bits) return null;
        const value = reader.read(bits);
        const chunk = String(value).padStart(digits, '0');
        if (chunk.length !== digits) return null;
        text += chunk;
        for (const ch of chunk) allBytes.push(ch.charCodeAt(0));
        count -= digits;
      }
    } else if (mode === 2) {
      flush();
      let count = reader.read(COUNT_BITS.alphanumeric[tier]);
      while (count > 0) {
        if (count >= 2) {
          if (reader.remaining < 11) return null;
          const value = reader.read(11);
          if (value >= 45 * 45) return null;
          const pair = ALNUM[Math.floor(value / 45)] + ALNUM[value % 45];
          text += pair;
          allBytes.push(pair.charCodeAt(0), pair.charCodeAt(1));
          count -= 2;
        } else {
          if (reader.remaining < 6) return null;
          const value = reader.read(6);
          if (value >= 45) return null;
          text += ALNUM[value];
          allBytes.push(ALNUM.charCodeAt(value));
          count -= 1;
        }
      }
    } else if (mode === 4) {
      const count = reader.read(COUNT_BITS.byte[tier]);
      if (reader.remaining < count * 8) return null;
      for (let i = 0; i < count; i++) pending.push(reader.read(8));
    } else if (mode === 8) {
      flush();
      const count = reader.read(COUNT_BITS.kanji[tier]);
      if (reader.remaining < count * 13) return null;
      const sjis: number[] = [];
      for (let i = 0; i < count; i++) {
        const v = reader.read(13);
        let code = (Math.floor(v / 0xc0) << 8) | (v % 0xc0);
        code += code + 0x8140 <= 0x9ffc ? 0x8140 : 0xc140;
        sjis.push(code >> 8, code & 0xff);
      }
      try {
        text += new TextDecoder('shift_jis').decode(Uint8Array.from(sjis));
      } catch {
        text += '?'.repeat(count);
      }
      allBytes.push(...sjis);
    } else if (mode === 7) {
      flush();
      if (reader.remaining < 8) return null;
      const first = reader.read(8);
      if ((first & 0x80) === 0) eci = first;
      else if ((first & 0xc0) === 0x80) eci = ((first & 0x3f) << 8) | reader.read(8);
      else if ((first & 0xe0) === 0xc0) eci = ((first & 0x1f) << 16) | reader.read(16);
      else return null;
    } else if (mode === 3) {
      if (reader.remaining < 16) return null; // structured append header: parity + sequence, ignored
      reader.read(16);
    } else if (mode === 5) {
      /* FNC1 (first position): nothing to read */
    } else if (mode === 9) {
      if (reader.remaining < 8) return null;
      reader.read(8);
    } else {
      return null;
    }
  }
  flush();
  return { text, bytes: allBytes };
}
