import type { GoogleSignInNonce } from "../domain/google-sign-in-nonce.ts";

export interface GoogleSignInNonceRepository {
  add(nonce: GoogleSignInNonce): void;
  /**
   * Marks the nonce of this hash used, only if it is unused and unexpired at `now`; answers whether
   * it was, so two sign-ins with one nonce can't both pass.
   */
  use(familyId: string, nonceHash: Uint8Array, now: Date): boolean;
  /** Removes the nonces used or expired by `now`; answers how many. */
  removeEnded(familyId: string, now: Date): number;
}
