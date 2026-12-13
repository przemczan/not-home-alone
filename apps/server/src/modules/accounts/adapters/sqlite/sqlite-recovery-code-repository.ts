import { randomUUID } from "node:crypto";
import { and, count, eq, isNull } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { RecoveryCodeRepository } from "../../ports/second-factor-repository.ts";
import { recoveryCodes } from "./schema.ts";

export class SqliteRecoveryCodeRepository implements RecoveryCodeRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  replaceForMember(
    familyId: string,
    memberId: string,
    codeHashes: readonly Buffer[],
    createdAt: Date,
  ): void {
    this.removeAllForMember(familyId, memberId);
    if (codeHashes.length === 0) return;
    this.#db
      .insert(recoveryCodes)
      .values(
        codeHashes.map((codeHash) => ({
          id: randomUUID(),
          familyId,
          memberId,
          codeHash,
          createdAt,
          usedAt: null,
        })),
      )
      .run();
  }

  use(familyId: string, memberId: string, codeHash: Buffer, usedAt: Date): boolean {
    // One statement decides, so two requests with the same code can't both use it.
    const result = this.#db
      .update(recoveryCodes)
      .set({ usedAt })
      .where(
        and(
          eq(recoveryCodes.familyId, familyId),
          eq(recoveryCodes.memberId, memberId),
          eq(recoveryCodes.codeHash, codeHash),
          isNull(recoveryCodes.usedAt),
        ),
      )
      .run();
    return result.changes > 0;
  }

  countUnused(familyId: string, memberId: string): number {
    const row = this.#db
      .select({ unused: count() })
      .from(recoveryCodes)
      .where(
        and(
          eq(recoveryCodes.familyId, familyId),
          eq(recoveryCodes.memberId, memberId),
          isNull(recoveryCodes.usedAt),
        ),
      )
      .get();
    return row?.unused ?? 0;
  }

  hasAny(familyId: string, memberId: string): boolean {
    const row = this.#db
      .select({ id: recoveryCodes.id })
      .from(recoveryCodes)
      .where(and(eq(recoveryCodes.familyId, familyId), eq(recoveryCodes.memberId, memberId)))
      .limit(1)
      .get();
    return row !== undefined;
  }

  removeAllForMember(familyId: string, memberId: string): number {
    return this.#db
      .delete(recoveryCodes)
      .where(and(eq(recoveryCodes.familyId, familyId), eq(recoveryCodes.memberId, memberId)))
      .run().changes;
  }
}
