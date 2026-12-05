
import { createElement, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { QrCameraScanner } from '@serotask/ngx-qr/core';
import type { QrInversionMode, QrScanResult } from '@serotask/ngx-qr/core';

export interface QrScannerProps {
  onScan: (result: QrScanResult) => void;
  onError?: (error: Error) => void;
  /** Set to false to stop the camera (default true). */
  active?: boolean;
  /** 'environment' = back camera (default), 'user' = front camera. */
  facingMode?: 'environment' | 'user';
  deviceId?: string | null;
  stopOnScan?: boolean;
  scanIntervalMs?: number;
  duplicateDelayMs?: number;
  inversionAttempts?: QrInversionMode;
  drawOutline?: boolean;
  outlineColor?: string;
  className?: string;
  style?: CSSProperties;
}

const FILL: CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'cover',
};

/**
 * <QrScanner onScan={(r) => console.log(r.data)} />
 * Camera access needs HTTPS (or localhost). In Next.js use it from a Client Component.
 */
export function QrScanner(props: QrScannerProps): ReactElement {
  const { active = true, facingMode = 'environment', deviceId = null, className, style } = props;
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const scannerRef = useRef<QrCameraScanner | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [, setScanning] = useState(false);

  // (re)create the scanner when the camera selection or active flag changes
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const p = latest.current;
    const scanner = new QrCameraScanner({
      video,
      overlay: overlayRef.current,
      facingMode,
      deviceId,
      stopOnScan: p.stopOnScan,
      scanIntervalMs: p.scanIntervalMs,
      duplicateDelayMs: p.duplicateDelayMs,
      inversionAttempts: p.inversionAttempts,
      drawOutline: p.drawOutline,
      outlineColor: p.outlineColor,
      onScan: (r) => latest.current.onScan(r),
      onError: (e) => latest.current.onError?.(e),
      onStateChange: setScanning,
    });
    scannerRef.current = scanner;
    if (active) void scanner.start();
    return () => {
      scanner.stop();
      scannerRef.current = null;
    };
  }, [active, facingMode, deviceId]);

  // live-update the other options
  useEffect(() => {
    scannerRef.current?.update({
      stopOnScan: props.stopOnScan,
      scanIntervalMs: props.scanIntervalMs,
      duplicateDelayMs: props.duplicateDelayMs,
      inversionAttempts: props.inversionAttempts,
      drawOutline: props.drawOutline,
      outlineColor: props.outlineColor,
    });
  }, [props.stopOnScan, props.scanIntervalMs, props.duplicateDelayMs, props.inversionAttempts, props.drawOutline, props.outlineColor]);

  return createElement(
    'div',
    {
      className,
      style: {
        position: 'relative',
        width: '100%',
        maxWidth: 480,
        aspectRatio: '4 / 3',
        background: '#000',
        borderRadius: 12,
        overflow: 'hidden',
        ...style,
      },
    },
    createElement('video', { ref: videoRef, playsInline: true, muted: true, style: FILL }),
    createElement('canvas', { ref: overlayRef, style: FILL }),
  );
}
