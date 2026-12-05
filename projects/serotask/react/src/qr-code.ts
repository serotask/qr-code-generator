
import { createElement, useEffect, useMemo, useState } from 'react';
import type { ImgHTMLAttributes, ReactElement } from 'react';
import { renderStyledQrSvg, svgToDataUrl } from '@serotask/ngx-qr/core';
import type { QrStyleOptions } from '@serotask/ngx-qr/core';

export interface UseStyledQrResult {
  /** `data:image/svg+xml` URL, ready for <img src>. Empty until rendered. */
  src: string;
  /** SVG markup (for download / inline use). */
  svg: string;
  error: Error | null;
}

const EMPTY: UseStyledQrResult = { src: '', svg: '', error: null };

/** Render a styled QR code. Re-renders when `value` or any option changes. Safe for SSR (renders on the client). */
export function useStyledQr(value: string, options?: QrStyleOptions): UseStyledQrResult {
  const [state, setState] = useState<UseStyledQrResult>(EMPTY);
  // options is usually an inline object, so compare by content instead of identity
  const optionsKey = useMemo(() => JSON.stringify(options ?? {}), [options]);

  useEffect(() => {
    let cancelled = false;
    if (!value) {
      setState(EMPTY);
      return;
    }
    renderStyledQrSvg(value, JSON.parse(optionsKey) as QrStyleOptions)
      .then((svg) => {
        if (!cancelled) setState({ svg, src: svgToDataUrl(svg), error: null });
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ svg: '', src: '', error: e instanceof Error ? e : new Error(String(e)) });
      });
    return () => {
      cancelled = true;
    };
  }, [value, optionsKey]);

  return state;
}

export interface QrCodeProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'value' | 'onError'> {
  value: string;
  options?: QrStyleOptions;
  /** Called with the SVG markup after every render. */
  onRendered?: (svg: string) => void;
  onError?: (error: Error) => void;
}

/** <QrCode value="https://example.com" options={{ dotStyle: 'dots', eyeStyle: 'circle' }} /> */
export function QrCode(props: QrCodeProps): ReactElement | null {
  const { value, options, onRendered, onError, alt = 'QR code', ...imgProps } = props;
  const { src, svg, error } = useStyledQr(value, options);

  useEffect(() => {
    if (svg) onRendered?.(svg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [svg]);
  useEffect(() => {
    if (error) onError?.(error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  return src ? createElement('img', { ...imgProps, src, alt }) : null;
}
