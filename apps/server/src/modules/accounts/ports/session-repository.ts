import type { Session, SessionLifetimes } from "../domain/session.ts";

export interface SessionRepository {
  add(session: Session): void;
  findById(familyId: string, sessionId: string): Session | undefined;
  findByTokenHash(familyId: string, tokenHash: Uint8Array): Session | undefined;
  /** The member's sessions, ended ones included: whoever reads them checks the lifetimes. */
  listForMember(familyId: string, memberId: string): readonly Session[];
  updateLastUsed(familyId: string, sessionId: string, lastUsedAt: Date): void;
  /** Swaps the session's token and renews its recent sign-in, after a confirmed password. */
  renew(familyId: string, sessionId: string, tokenHash: Uint8Array, recentSignInAt: Date): void;
  /** Every session's id, ended ones not yet swept included. */
  listIds(familyId: string): readonly string[];
  remove(familyId: string, sessionId: string): void;
  /** Removes every session of the member; answers their ids. */
  removeAllForMember(familyId: string, memberId: string): readonly string[];
  /** Removes the sessions that ended by `now` under `lifetimes`; answers their ids. */
  removeEnded(familyId: string, lifetimes: SessionLifetimes, now: Date): readonly string[];
}
