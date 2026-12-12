import type { Session } from "../domain/session.ts";

export interface SessionRepository {
  add(session: Session): void;
  findByTokenHash(familyId: string, tokenHash: Uint8Array): Session | undefined;
  updateLastUsed(familyId: string, sessionId: string, lastUsedAt: Date): void;
  /** Swaps the session's token and renews its recent sign-in, after a confirmed password. */
  renew(familyId: string, sessionId: string, tokenHash: Uint8Array, recentSignInAt: Date): void;
  remove(familyId: string, sessionId: string): void;
}
