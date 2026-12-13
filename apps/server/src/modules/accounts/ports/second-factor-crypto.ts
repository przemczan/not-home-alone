/**
 * Seals a value with a key of the instance's secret key, bound to a context such as the member it
 * belongs to: a TOTP secret at rest, or an enrolment token in flight.
 */
export interface SecretSealer {
  seal(plain: Uint8Array, context: string): Buffer;
  /** The plain value, or null when it was changed or sealed for another context. */
  open(sealed: Uint8Array, context: string): Buffer | null;
}

/** The HMAC a recovery code is stored as, keyed from the instance's secret key. */
export interface RecoveryCodeHasher {
  hashOf(normalizedCode: string): Buffer;
}

/** Draws the QR code an authenticator app scans. */
export interface QrCodeRenderer {
  /** The QR code of `text` as an `image/svg+xml` data URL. */
  svgDataUrl(text: string): Promise<string>;
}
