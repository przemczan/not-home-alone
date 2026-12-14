import { and, eq, lt } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import { appliedChangeCutoff } from "../../domain/applied-changes.ts";
import type { AppliedChanges } from "../../ports/applied-changes.ts";
import { shoppingAppliedChanges } from "./schema.ts";

/**
 * Every query filters by `family_id`. It shares the repository's connection, so a change recorded
 * in a service's transaction is rolled back with the change itself.
 */
export class SqliteAppliedChanges implements AppliedChanges {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  wasApplied(familyId: string, memberId: string, changeId: string): boolean {
    // A row past 30 days that no later change pruned yet still counts: a device never sends a
    // change that old, so it can only be a repeat.
    const row = this.#db
      .select({ changeId: shoppingAppliedChanges.changeId })
      .from(shoppingAppliedChanges)
      .where(
        and(
          eq(shoppingAppliedChanges.familyId, familyId),
          eq(shoppingAppliedChanges.memberId, memberId),
          eq(shoppingAppliedChanges.changeId, changeId),
        ),
      )
      .get();
    return row !== undefined;
  }

  record(familyId: string, memberId: string, changeId: string, appliedAt: Date): void {
    this.#db
      .delete(shoppingAppliedChanges)
      .where(
        and(
          eq(shoppingAppliedChanges.familyId, familyId),
          lt(shoppingAppliedChanges.appliedAt, appliedChangeCutoff(appliedAt)),
        ),
      )
      .run();
    this.#db
      .insert(shoppingAppliedChanges)
      .values({ familyId, memberId, changeId, appliedAt })
      .run();
  }
}
