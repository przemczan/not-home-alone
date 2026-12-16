/**
 * A single-use nonce for one phone Google account sign-in
 * (docs/accounts-and-access/decisions/0026-phone-google-account-sign-in.md): the app passes it to
 * Android's account picker, Google puts it in the ID token, and the sign-in uses it up, so a token
 * seen once can't sign in again.
 */

export const GOOGLE_SIGN_IN_NONCE_LIFETIME_MS = 5 * 60 * 1000;

/** A nonce issued to the app. The nonce itself is never stored, only its SHA-256. */
export interface GoogleSignInNonce {
  readonly id: string;
  readonly familyId: string;
  readonly nonceHash: Uint8Array;
  readonly expiresAt: Date;
  /** When a sign-in used it up; null until then. */
  readonly usedAt: Date | null;
}
