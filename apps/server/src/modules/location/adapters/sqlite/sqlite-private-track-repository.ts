import { and, eq, type SQL } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { PrivateTrackRepository, TrackPosition } from "../../ports/reminder-repository.ts";
import {
  locationConnectionLatest,
  locationConnectionPlacePresence,
  locationOwnLatest,
  locationOwnPlacePresence,
} from "./schema.ts";

export interface TrackTables {
  readonly latest: typeof locationOwnLatest | typeof locationConnectionLatest;
  readonly presence: typeof locationOwnPlacePresence | typeof locationConnectionPlacePresence;
}

/** What the members' own reminders alone read. */
export const ownTrackTables: TrackTables = {
  latest: locationOwnLatest,
  presence: locationOwnPlacePresence,
};

/** What connections alone are told from. */
export const connectionTrackTables: TrackTables = {
  latest: locationConnectionLatest,
  presence: locationConnectionPlacePresence,
};

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqlitePrivateTrackRepository implements PrivateTrackRepository {
  readonly #db: Db;
  readonly #latest: TrackTables["latest"];
  readonly #presence: TrackTables["presence"];

  constructor(db: Db, { latest, presence }: TrackTables) {
    this.#db = db;
    this.#latest = latest;
    this.#presence = presence;
  }

  latestOf(familyId: string, memberId: string): TrackPosition | undefined {
    return this.#select(familyId, eq(this.#latest.memberId, memberId))[0];
  }

  listLatest(familyId: string): readonly TrackPosition[] {
    return this.#select(familyId);
  }

  saveLatest(familyId: string, position: TrackPosition): void {
    const { memberId, ...values } = position;
    this.#db
      .insert(this.#latest)
      .values({ familyId, memberId, ...values })
      .onConflictDoUpdate({
        target: [this.#latest.familyId, this.#latest.memberId],
        set: values,
      })
      .run();
  }

  insideOf(familyId: string, memberId: string): ReadonlySet<string> {
    const rows = this.#inside(familyId, eq(this.#presence.memberId, memberId));
    return new Set(rows.map((row) => row.placeId));
  }

  replaceInsideOf(familyId: string, memberId: string, placeIds: ReadonlySet<string>): void {
    this.#replaceInside(
      familyId,
      eq(this.#presence.memberId, memberId),
      [...placeIds].map((placeId) => ({ memberId, placeId })),
    );
  }

  membersInside(familyId: string, placeId: string): ReadonlySet<string> {
    const rows = this.#inside(familyId, eq(this.#presence.placeId, placeId));
    return new Set(rows.map((row) => row.memberId));
  }

  replaceMembersInside(familyId: string, placeId: string, memberIds: ReadonlySet<string>): void {
    this.#replaceInside(
      familyId,
      eq(this.#presence.placeId, placeId),
      [...memberIds].map((memberId) => ({ memberId, placeId })),
    );
  }

  clear(familyId: string, memberId: string): void {
    this.replaceInsideOf(familyId, memberId, new Set());
    this.#db
      .delete(this.#latest)
      .where(and(eq(this.#latest.familyId, familyId), eq(this.#latest.memberId, memberId)))
      .run();
  }

  #select(familyId: string, which?: SQL): readonly TrackPosition[] {
    return this.#db
      .select({
        memberId: this.#latest.memberId,
        recordedAt: this.#latest.recordedAt,
        latitude: this.#latest.latitude,
        longitude: this.#latest.longitude,
        accuracyM: this.#latest.accuracyM,
        silentAtRest: this.#latest.silentAtRest,
      })
      .from(this.#latest)
      .where(and(eq(this.#latest.familyId, familyId), which))
      .all();
  }

  #inside(familyId: string, which: SQL) {
    return this.#db
      .select()
      .from(this.#presence)
      .where(and(eq(this.#presence.familyId, familyId), which))
      .all();
  }

  #replaceInside(
    familyId: string,
    which: SQL,
    rows: readonly { readonly memberId: string; readonly placeId: string }[],
  ): void {
    this.#db
      .delete(this.#presence)
      .where(and(eq(this.#presence.familyId, familyId), which))
      .run();
    if (rows.length === 0) return;
    this.#db
      .insert(this.#presence)
      .values(rows.map((row) => ({ familyId, ...row })))
      .run();
  }
}
