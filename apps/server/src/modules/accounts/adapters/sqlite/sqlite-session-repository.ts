import { and, desc, eq, lte, or, type SQL } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { Session, SessionLifetime, SessionLifetimes } from "../../domain/session.ts";
import type { SessionRepository } from "../../ports/session-repository.ts";
import { sessions } from "./schema.ts";

export class SqliteSessionRepository implements SessionRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(session: Session): void {
    this.#db
      .insert(sessions)
      .values({ ...session, tokenHash: Buffer.from(session.tokenHash) })
      .run();
  }

  findById(familyId: string, sessionId: string): Session | undefined {
    return this.#db
      .select()
      .from(sessions)
      .where(and(eq(sessions.familyId, familyId), eq(sessions.id, sessionId)))
      .get();
  }

  findByTokenHash(familyId: string, tokenHash: Uint8Array): Session | undefined {
    return this.#db
      .select()
      .from(sessions)
      .where(and(eq(sessions.familyId, familyId), eq(sessions.tokenHash, Buffer.from(tokenHash))))
      .get();
  }

  listForMember(familyId: string, memberId: string): readonly Session[] {
    return this.#db
      .select()
      .from(sessions)
      .where(and(eq(sessions.familyId, familyId), eq(sessions.memberId, memberId)))
      .orderBy(desc(sessions.lastUsedAt), desc(sessions.createdAt))
      .all();
  }

  updateLastUsed(familyId: string, sessionId: string, lastUsedAt: Date): void {
    this.#db
      .update(sessions)
      .set({ lastUsedAt })
      .where(and(eq(sessions.familyId, familyId), eq(sessions.id, sessionId)))
      .run();
  }

  renew(familyId: string, sessionId: string, tokenHash: Uint8Array, recentSignInAt: Date): void {
    this.#db
      .update(sessions)
      .set({ tokenHash: Buffer.from(tokenHash), recentSignInAt, lastUsedAt: recentSignInAt })
      .where(and(eq(sessions.familyId, familyId), eq(sessions.id, sessionId)))
      .run();
  }

  listIds(familyId: string): readonly string[] {
    return this.#db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.familyId, familyId))
      .all()
      .map((row) => row.id);
  }

  remove(familyId: string, sessionId: string): void {
    this.#db
      .delete(sessions)
      .where(and(eq(sessions.familyId, familyId), eq(sessions.id, sessionId)))
      .run();
  }

  removeAllForMember(familyId: string, memberId: string): readonly string[] {
    return this.#db
      .delete(sessions)
      .where(and(eq(sessions.familyId, familyId), eq(sessions.memberId, memberId)))
      .returning({ id: sessions.id })
      .all()
      .map((row) => row.id);
  }

  removeEnded(familyId: string, lifetimes: SessionLifetimes, now: Date): readonly string[] {
    return this.#db
      .delete(sessions)
      .where(
        and(
          eq(sessions.familyId, familyId),
          or(
            and(eq(sessions.sharedDevice, false), endedBy(lifetimes.own, now)),
            and(eq(sessions.sharedDevice, true), endedBy(lifetimes.shared, now)),
          ),
        ),
      )
      .returning({ id: sessions.id })
      .all()
      .map((row) => row.id);
  }
}

/** Whether a session of this lifetime ended by `now`, as `hasEnded` decides it. */
function endedBy(lifetime: SessionLifetime, now: Date): SQL | undefined {
  return or(
    lte(sessions.lastUsedAt, new Date(now.getTime() - lifetime.idleMs)),
    lte(sessions.createdAt, new Date(now.getTime() - lifetime.maxMs)),
  );
}
