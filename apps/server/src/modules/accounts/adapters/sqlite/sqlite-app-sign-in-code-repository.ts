import { and, eq, gt, isNull, lte } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { AppSignInCode } from "../../domain/app-sign-in-code.ts";
import type { AppSignInCodeRepository } from "../../ports/app-sign-in-code-repository.ts";
import { appSignInCodes } from "./schema.ts";

export class SqliteAppSignInCodeRepository implements AppSignInCodeRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(code: AppSignInCode): void {
    this.#db
      .insert(appSignInCodes)
      .values({ ...code, codeHash: Buffer.from(code.codeHash) })
      .run();
  }

  findByCodeHash(familyId: string, codeHash: Uint8Array): AppSignInCode | undefined {
    return this.#db
      .select()
      .from(appSignInCodes)
      .where(
        and(
          eq(appSignInCodes.familyId, familyId),
          eq(appSignInCodes.codeHash, Buffer.from(codeHash)),
        ),
      )
      .get();
  }

  use(familyId: string, codeId: string, now: Date): boolean {
    // One statement decides, so two swaps of the same code can't both pass.
    const result = this.#db
      .update(appSignInCodes)
      .set({ usedAt: now })
      .where(
        and(
          eq(appSignInCodes.familyId, familyId),
          eq(appSignInCodes.id, codeId),
          isNull(appSignInCodes.usedAt),
          gt(appSignInCodes.expiresAt, now),
        ),
      )
      .run();
    return result.changes === 1;
  }

  setSession(familyId: string, codeId: string, sessionId: string): void {
    this.#db
      .update(appSignInCodes)
      .set({ sessionId })
      .where(and(eq(appSignInCodes.familyId, familyId), eq(appSignInCodes.id, codeId)))
      .run();
  }

  removeExpired(familyId: string, now: Date): number {
    return this.#db
      .delete(appSignInCodes)
      .where(and(eq(appSignInCodes.familyId, familyId), lte(appSignInCodes.expiresAt, now)))
      .run().changes;
  }
}
