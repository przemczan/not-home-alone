import { randomUUID } from "node:crypto";
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { SharingPeriod, SharingPeriodChanges } from "../../domain/sharing-periods.ts";
import type { SharingInterval } from "../../domain/who-sees-whom.ts";
import type { SharingPeriodRepository, ViewerInterval } from "../../ports/sharing-repository.ts";
import { locationSharingPeriods } from "./schema.ts";

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteSharingPeriodRepository implements SharingPeriodRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  listCurrentAndComing(familyId: string, memberId: string, now: Date): readonly SharingPeriod[] {
    return this.#db
      .select()
      .from(locationSharingPeriods)
      .where(
        and(
          eq(locationSharingPeriods.familyId, familyId),
          eq(locationSharingPeriods.memberId, memberId),
          or(isNull(locationSharingPeriods.endedAt), gt(locationSharingPeriods.endedAt, now)),
        ),
      )
      .orderBy(
        asc(locationSharingPeriods.viewerId),
        asc(locationSharingPeriods.startedAt),
        asc(locationSharingPeriods.id),
      )
      .all()
      .map((row) => ({
        id: row.id,
        memberId: row.memberId,
        viewerId: row.viewerId,
        from: row.startedAt,
        to: row.endedAt,
      }));
  }

  apply(familyId: string, memberId: string, changes: SharingPeriodChanges): void {
    const own = (id: string) =>
      and(
        eq(locationSharingPeriods.familyId, familyId),
        eq(locationSharingPeriods.memberId, memberId),
        eq(locationSharingPeriods.id, id),
      );
    for (const end of changes.ends) {
      this.#db.update(locationSharingPeriods).set({ endedAt: end.to }).where(own(end.id)).run();
    }
    if (changes.deletions.length > 0) {
      this.#db
        .delete(locationSharingPeriods)
        .where(
          and(
            eq(locationSharingPeriods.familyId, familyId),
            eq(locationSharingPeriods.memberId, memberId),
            inArray(locationSharingPeriods.id, [...changes.deletions]),
          ),
        )
        .run();
    }
    if (changes.additions.length > 0) {
      this.#db
        .insert(locationSharingPeriods)
        .values(
          changes.additions.map((addition) => ({
            id: randomUUID(),
            familyId,
            memberId,
            viewerId: addition.viewerId,
            startedAt: addition.from,
            endedAt: addition.to,
          })),
        )
        .run();
    }
  }

  listBetween(
    familyId: string,
    memberId: string,
    viewerId: string,
    from: Date,
    to: Date,
  ): readonly SharingInterval[] {
    return this.#db
      .select({ from: locationSharingPeriods.startedAt, to: locationSharingPeriods.endedAt })
      .from(locationSharingPeriods)
      .where(
        and(
          eq(locationSharingPeriods.familyId, familyId),
          eq(locationSharingPeriods.memberId, memberId),
          eq(locationSharingPeriods.viewerId, viewerId),
          lt(locationSharingPeriods.startedAt, to),
          or(isNull(locationSharingPeriods.endedAt), gt(locationSharingPeriods.endedAt, from)),
        ),
      )
      .orderBy(asc(locationSharingPeriods.startedAt))
      .all();
  }

  listWithAnyoneBetween(
    familyId: string,
    memberId: string,
    from: Date,
    to: Date,
  ): readonly ViewerInterval[] {
    return this.#db
      .select({
        viewerId: locationSharingPeriods.viewerId,
        from: locationSharingPeriods.startedAt,
        to: locationSharingPeriods.endedAt,
      })
      .from(locationSharingPeriods)
      .where(
        and(
          eq(locationSharingPeriods.familyId, familyId),
          eq(locationSharingPeriods.memberId, memberId),
          lt(locationSharingPeriods.startedAt, to),
          or(isNull(locationSharingPeriods.endedAt), gt(locationSharingPeriods.endedAt, from)),
        ),
      )
      .all();
  }

  deleteEndedBefore(familyId: string, before: Date): void {
    this.#db
      .delete(locationSharingPeriods)
      .where(
        and(
          eq(locationSharingPeriods.familyId, familyId),
          isNotNull(locationSharingPeriods.endedAt),
          lt(locationSharingPeriods.endedAt, before),
        ),
      )
      .run();
  }
}
