import { eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { HomeOrAwayEndingRepository } from "../../ports/home-or-away-ending-repository.ts";
import { locationHomeOrAwayEndings } from "./schema.ts";

export class SqliteHomeOrAwayEndingRepository implements HomeOrAwayEndingRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  isToTell(familyId: string): boolean {
    return (
      this.#db
        .select()
        .from(locationHomeOrAwayEndings)
        .where(eq(locationHomeOrAwayEndings.familyId, familyId))
        .get() !== undefined
    );
  }

  told(familyId: string): void {
    this.#db
      .delete(locationHomeOrAwayEndings)
      .where(eq(locationHomeOrAwayEndings.familyId, familyId))
      .run();
  }
}
