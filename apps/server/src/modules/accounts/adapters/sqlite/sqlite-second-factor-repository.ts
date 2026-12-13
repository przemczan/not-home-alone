import { and, asc, eq, isNull, lt, or } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { SecondFactor } from "../../domain/sign-in-methods.ts";
import type { SecondFactorRepository } from "../../ports/second-factor-repository.ts";
import { secondFactors } from "./schema.ts";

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

  hasAny(familyId: string, memberId: string): boolean {
    const row = this.#db
      .select({ id: secondFactors.id })
      .from(secondFactors)
      .where(and(eq(secondFactors.familyId, familyId), eq(secondFactors.memberId, memberId)))
      .limit(1)
      .get();
    return row !== undefined;
  }

  add(secondFactor: SecondFactor): void {
    this.#db.insert(secondFactors).values(secondFactor).run();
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
