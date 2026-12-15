import type { AppSignInCode } from "../domain/app-sign-in-code.ts";

export interface AppSignInCodeRepository {
  add(code: AppSignInCode): void;
  findByCodeHash(familyId: string, codeHash: Uint8Array): AppSignInCode | undefined;
  /**
   * Marks the code used, only if it is unused and unexpired at `now`; answers whether it was, so
   * two swaps of one code can't both pass.
   */
  use(familyId: string, codeId: string, now: Date): boolean;
  /** Names the app session the code's swap started, so a reuse can end it. */
  setSession(familyId: string, codeId: string, sessionId: string): void;
  /** Removes the codes that expired by `now`, used or not; answers how many. */
  removeExpired(familyId: string, now: Date): number;
}
