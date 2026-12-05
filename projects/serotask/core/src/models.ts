import type { EncoderEcl } from './encoder';

/** QR error correction level. L ~7%, M ~15%, Q ~25%, H ~30% recovery. */
export type QrErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';

/** How the scanner should treat inverted (light-on-dark) codes. */
export type QrInversionMode = 'dontInvert' | 'onlyInvert' | 'attemptBoth' | 'invertFirst';

export interface QrPoint {
  x: number;
  y: number;
}

export interface QrLocation {
  topLeftCorner: QrPoint;
  topRightCorner: QrPoint;
  bottomRightCorner: QrPoint;
  bottomLeftCorner: QrPoint;
  topLeftFinderPattern: QrPoint;
  topRightFinderPattern: QrPoint;
  bottomLeftFinderPattern: QrPoint;
  /** Only present for versions with an alignment pattern when it was located. */
  bottomRightAlignmentPattern?: QrPoint;
}

/** Result returned by the scanner. */
export interface QrScanResult {
  /** Decoded text. */
  data: string;
  /** Raw bytes of the message. */
  binaryData: number[];
  version: number;
  errorCorrectionLevel: EncoderEcl;
  mask: number;
  /** Codewords repaired by error correction (0 = clean read). */
  correctedErrors: number;
  location: QrLocation;
}

export interface QrGenerateOptions {
  /** Output size in px (default 256). */
  width?: number;
  /** Quiet-zone size in modules (default 2). */
  margin?: number;
  /** Error correction level (default 'M'). */
  errorCorrectionLevel?: QrErrorCorrectionLevel;
  /** Color of the dark modules (default #000000). */
  darkColor?: string;
  /** Background color (default #ffffff). */
  lightColor?: string;
}

export interface QrDecodeOptions {
  /** Default 'attemptBoth'. */
  inversionAttempts?: QrInversionMode;
  /** Large images are downscaled so the longest side is at most this (default 1600). */
  maxDimension?: number;
  /** 'fast' tries fewer thresholding strategies (good for live video). Default 'thorough'. */
  effort?: 'fast' | 'thorough';
}

/* ------------------------------------------------------------------ */
/*  Styled QR (custom pattern / eyes / logo / frame / gradient)        */
/* ------------------------------------------------------------------ */

/** Shape of the data modules. */
export type QrDotStyle = 'square' | 'rounded' | 'dots';
/** Shape of the three big corner "eyes". */
export type QrEyeStyle = 'square' | 'rounded' | 'circle';
/** Decorative frame around the code. */
export type QrFrameStyle = 'none' | 'box' | 'label';

export interface QrGradient {
  from: string;
  to: string;
  /** Degrees, 0 = left→right, 90 = top→bottom (default 45). */
  angle?: number;
}

export interface QrLogoOptions {
  /** Image URL or data URL (URLs are fetched and inlined automatically). */
  src: string;
  /** Logo width as a fraction of the QR width, 0.1–0.3 (default 0.22). */
  size?: number;
  /** Clear space around the logo, in modules (default 0.6). */
  padding?: number;
  shape?: 'rounded' | 'circle';
  /** Plate behind the logo (default: the QR background). */
  backgroundColor?: string;
}

export interface QrFrameOptions {
  style: QrFrameStyle;
  color?: string;
  /** Only for style 'label' (default "SCAN ME"). */
  text?: string;
  textColor?: string;
}

export interface QrStyleOptions {
  /** Output width in px (default 320). */
  size?: number;
  /** Quiet zone in modules (default 2). */
  margin?: number;
  /** Ignored (forced to 'H') when a logo is present. Default 'M'. */
  errorCorrectionLevel?: QrErrorCorrectionLevel;
  dotStyle?: QrDotStyle;
  dotColor?: string;
  /** Overrides dotColor when set. */
  dotGradient?: QrGradient;
  eyeStyle?: QrEyeStyle;
  /** Outer ring of the eyes (default: same fill as the dots). */
  eyeColor?: string;
  /** Inner square of the eyes (default: eyeColor). */
  eyeInnerColor?: string;
  /** Use 'transparent' for no background (default #ffffff). */
  backgroundColor?: string;
  logo?: QrLogoOptions;
  frame?: QrFrameOptions;
}

export interface QrStyleTemplate {
  id: string;
  name: string;
  /** Hint for UIs: this template looks best with a center logo. */
  withLogo: boolean;
  options: QrStyleOptions;
}
