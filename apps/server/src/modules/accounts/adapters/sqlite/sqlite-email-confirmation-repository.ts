import { and, desc, eq, gt, isNotNull, isNull, lte, or } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { EmailConfirmation } from "../../domain/email-confirmation.ts";
import type { EmailConfirmationRepository } from "../../ports/email-confirmation-repository.ts";
import { emailConfirmations } from "./schema.ts";

export class SqliteEmailConfirmationRepository implements EmailConfirmationRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  add(confirmation: EmailConfirmation): void {
    this.#db
      .insert(emailConfirmations)
      .values({ ...confirmation, tokenHash: Buffer.from(confirmation.tokenHash) })
      .run();
  }

  findByTokenHash(familyId: string, tokenHash: Uint8Array): EmailConfirmation | undefined {
    return this.#db
      .select()
      .from(emailConfirmations)
      .where(
        and(
          eq(emailConfirmations.familyId, familyId),
          eq(emailConfirmations.tokenHash, Buffer.from(tokenHash)),
        ),
      )
      .get();
  }

  findLatestUnused(familyId: string, memberId: string): EmailConfirmation | undefined {
    return this.#db
      .select()
      .from(emailConfirmations)
      .where(
        and(
          eq(emailConfirmations.familyId, familyId),
          eq(emailConfirmations.memberId, memberId),
          isNull(emailConfirmations.usedAt),
        ),
      )
      .orderBy(desc(emailConfirmations.createdAt))
      .limit(1)
      .get();
  }

  markUsed(familyId: string, confirmationId: string, now: Date): boolean {
    const result = this.#db
      .update(emailConfirmations)
      .set({ usedAt: now })
      .where(
        and(
          eq(emailConfirmations.familyId, familyId),
          eq(emailConfirmations.id, confirmationId),
          isNull(emailConfirmations.usedAt),
          gt(emailConfirmations.expiresAt, now),
        ),
      )
      .run();
    return result.changes === 1;
  }

  removeForMember(familyId: string, memberId: string): void {
    this.#db
      .delete(emailConfirmations)
      .where(
        and(eq(emailConfirmations.familyId, familyId), eq(emailConfirmations.memberId, memberId)),
      )
      .run();
  }

  removeEnded(familyId: string, now: Date): number {
    return this.#db
      .delete(emailConfirmations)
      .where(
        and(
          eq(emailConfirmations.familyId, familyId),
          or(isNotNull(emailConfirmations.usedAt), lte(emailConfirmations.expiresAt, now)),
        ),
      )
      .run().changes;
  }
}
