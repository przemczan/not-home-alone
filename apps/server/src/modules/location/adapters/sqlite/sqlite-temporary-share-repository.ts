import { and, asc, eq, isNotNull, lte } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { TemporaryShare } from "../../domain/who-sees-whom.ts";
import type { TemporaryShareRepository } from "../../ports/sharing-repository.ts";
import { locationTemporaryShares } from "./schema.ts";

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteTemporaryShareRepository implements TemporaryShareRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  listOf(familyId: string, memberId: string): readonly TemporaryShare[] {
    return this.#read(familyId, memberId);
  }

  list(familyId: string): readonly TemporaryShare[] {
    return this.#read(familyId);
  }

  add(familyId: string, share: TemporaryShare): void {
    this.#db
      .insert(locationTemporaryShares)
      .values({
        id: share.id,
        familyId,
        memberId: share.memberId,
        viewerIds: share.viewerIds,
        startsAt: share.from,
        endsAt: share.until,
      })
      .run();
  }

  delete(familyId: string, shareId: string): boolean {
    const { changes } = this.#db
      .delete(locationTemporaryShares)
      .where(
        and(
          eq(locationTemporaryShares.familyId, familyId),
          eq(locationTemporaryShares.id, shareId),
        ),
      )
      .run();
    return changes > 0;
  }

  deleteEnded(familyId: string, memberId: string, now: Date): void {
    this.#db
      .delete(locationTemporaryShares)
      .where(
        and(
          eq(locationTemporaryShares.familyId, familyId),
          eq(locationTemporaryShares.memberId, memberId),
          isNotNull(locationTemporaryShares.endsAt),
          lte(locationTemporaryShares.endsAt, now),
        ),
      )
      .run();
  }

  #read(familyId: string, memberId?: string): readonly TemporaryShare[] {
    return this.#db
      .select()
      .from(locationTemporaryShares)
      .where(
        and(
          eq(locationTemporaryShares.familyId, familyId),
          memberId === undefined ? undefined : eq(locationTemporaryShares.memberId, memberId),
        ),
      )
      .orderBy(asc(locationTemporaryShares.startsAt), asc(locationTemporaryShares.id))
      .all()
      .map((row) => ({
        id: row.id,
        memberId: row.memberId,
        viewerIds: row.viewerIds,
        from: row.startsAt,
        until: row.endsAt,
      }));
  }
}
