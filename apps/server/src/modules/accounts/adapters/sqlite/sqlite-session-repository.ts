import { and, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { Session } from "../../domain/session.ts";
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

  findByTokenHash(familyId: string, tokenHash: Uint8Array): Session | undefined {
    return this.#db
      .select()
      .from(sessions)
      .where(and(eq(sessions.familyId, familyId), eq(sessions.tokenHash, Buffer.from(tokenHash))))
      .get();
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

  remove(familyId: string, sessionId: string): void {
    this.#db
      .delete(sessions)
      .where(and(eq(sessions.familyId, familyId), eq(sessions.id, sessionId)))
      .run();
  }
}
