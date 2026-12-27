import { and, asc, eq, gte, lt } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { Position } from "../../domain/positions.ts";
import type { PositionRepository } from "../../ports/position-repository.ts";
import { locationLatest, locationPositions } from "./schema.ts";

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqlitePositionRepository implements PositionRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  addNew(familyId: string, positions: readonly Position[]): void {
    if (positions.length === 0) return;
    this.#db
      .insert(locationPositions)
      .values(positions.map((position) => ({ ...position, familyId })))
      .onConflictDoNothing({ target: locationPositions.id })
      .run();
  }

  latestOf(familyId: string, memberId: string): Position | undefined {
    return this.#db
      .select()
      .from(locationLatest)
      .where(and(eq(locationLatest.familyId, familyId), eq(locationLatest.memberId, memberId)))
      .all()
      .map(latestPositionOf)
      .at(0);
  }

  listLatest(familyId: string): readonly Position[] {
    return this.#db
      .select()
      .from(locationLatest)
      .where(eq(locationLatest.familyId, familyId))
      .all()
      .map(latestPositionOf);
  }

  saveLatest(familyId: string, position: Position): void {
    const { memberId, ...values } = position;
    this.#db
      .insert(locationLatest)
      .values({ familyId, memberId, ...values })
      .onConflictDoUpdate({
        target: [locationLatest.familyId, locationLatest.memberId],
        set: values,
      })
      .run();
  }

  listBetween(familyId: string, memberId: string, from: Date, to: Date): readonly Position[] {
    return this.#db
      .select()
      .from(locationPositions)
      .where(
        and(
          eq(locationPositions.familyId, familyId),
          eq(locationPositions.memberId, memberId),
          gte(locationPositions.recordedAt, from),
          lt(locationPositions.recordedAt, to),
        ),
      )
      .orderBy(asc(locationPositions.recordedAt), asc(locationPositions.id))
      .all()
      .map(positionOf);
  }

  deleteAllOf(familyId: string, memberId: string): void {
    this.#db
      .delete(locationPositions)
      .where(
        and(eq(locationPositions.familyId, familyId), eq(locationPositions.memberId, memberId)),
      )
      .run();
    this.#db
      .delete(locationLatest)
      .where(and(eq(locationLatest.familyId, familyId), eq(locationLatest.memberId, memberId)))
      .run();
  }

  deleteTakenBefore(familyId: string, before: Date): void {
    this.#db
      .delete(locationPositions)
      .where(
        and(eq(locationPositions.familyId, familyId), lt(locationPositions.recordedAt, before)),
      )
      .run();
  }
}

function latestPositionOf(row: typeof locationLatest.$inferSelect): Position {
  return { ...positionOf(row), silentAtRest: row.silentAtRest };
}

function positionOf(row: typeof locationPositions.$inferSelect): Position {
  return {
    id: row.id,
    memberId: row.memberId,
    recordedAt: row.recordedAt,
    receivedAt: row.receivedAt,
    latitude: row.latitude,
    longitude: row.longitude,
    accuracyM: row.accuracyM,
    mode: row.mode,
    moving: row.moving,
    silentAtRest: null,
    batteryPercent: row.batteryPercent,
  };
}
