import { and, asc, eq, isNull, lt, or } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import { PasskeyFailed } from "../../domain/errors.ts";
import { isPasskey, type Passkey, type SecondFactor } from "../../domain/sign-in-methods.ts";
import type { SecondFactorRepository } from "../../ports/second-factor-repository.ts";
import { secondFactors } from "./schema.ts";
import { isUniqueViolationOf } from "./sqlite-member-repository.ts";

export class SqliteSecondFactorRepository implements SecondFactorRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  listForMember(familyId: string, memberId: string): SecondFactor[] {
    return this.#db
      .select()
      .from(secondFactors)
      .where(and(eq(secondFactors.familyId, familyId), eq(secondFactors.memberId, memberId)))
      .orderBy(asc(secondFactors.createdAt), asc(secondFactors.id))
      .all();
  }

  findById(familyId: string, memberId: string, secondFactorId: string): SecondFactor | undefined {
    return this.#db
      .select()
      .from(secondFactors)
      .where(
        and(
          eq(secondFactors.familyId, familyId),
          eq(secondFactors.memberId, memberId),
          eq(secondFactors.id, secondFactorId),
        ),
      )
      .get();
  }

  findPasskeyByCredentialId(familyId: string, credentialId: string): Passkey | undefined {
    const row = this.#db
      .select()
      .from(secondFactors)
      .where(
        and(
          eq(secondFactors.familyId, familyId),
          eq(secondFactors.kind, "passkey"),
          eq(secondFactors.credentialId, credentialId),
        ),
      )
      .get();
    return row !== undefined && isPasskey(row) ? row : undefined;
  }

  add(secondFactor: SecondFactor): void {
    try {
      this.#db.insert(secondFactors).values(secondFactor).run();
    } catch (error) {
      if (isUniqueViolationOf(error, "second_factors.credential_id")) {
        throw new PasskeyFailed("already-added");
      }
      throw error;
    }
  }

  rename(familyId: string, memberId: string, secondFactorId: string, name: string): boolean {
    const result = this.#db
      .update(secondFactors)
      .set({ name })
      .where(
        and(
          eq(secondFactors.familyId, familyId),
          eq(secondFactors.memberId, memberId),
          eq(secondFactors.id, secondFactorId),
        ),
      )
      .run();
    return result.changes === 1;
  }

  recordPasskeyUse(
    familyId: string,
    secondFactorId: string,
    use: { readonly signCount: number; readonly backedUp: boolean; readonly usedAt: Date },
  ): void {
    this.#db
      .update(secondFactors)
      .set({ signCount: use.signCount, backedUp: use.backedUp, lastUsedAt: use.usedAt })
      .where(
        and(
          eq(secondFactors.familyId, familyId),
          eq(secondFactors.id, secondFactorId),
          eq(secondFactors.kind, "passkey"),
        ),
      )
      .run();
  }

  remove(familyId: string, secondFactorId: string): void {
    this.#db
      .delete(secondFactors)
      .where(and(eq(secondFactors.familyId, familyId), eq(secondFactors.id, secondFactorId)))
      .run();
  }

  markUsed(familyId: string, secondFactorId: string, step: number, usedAt: Date): boolean {
    // One statement decides, so two requests with the same code can't both pass the check.
    const result = this.#db
      .update(secondFactors)
      .set({ lastUsedStep: step, lastUsedAt: usedAt })
      .where(
        and(
          eq(secondFactors.familyId, familyId),
          eq(secondFactors.id, secondFactorId),
          or(isNull(secondFactors.lastUsedStep), lt(secondFactors.lastUsedStep, step)),
        ),
      )
      .run();
    return result.changes === 1;
  }

  removeAllForMember(familyId: string, memberId: string): number {
    return this.#db
      .delete(secondFactors)
      .where(and(eq(secondFactors.familyId, familyId), eq(secondFactors.memberId, memberId)))
      .run().changes;
  }
}
