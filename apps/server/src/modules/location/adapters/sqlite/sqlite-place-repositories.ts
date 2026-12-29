import { and, eq, type SQL } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { PlaceAlert, StoredPlace } from "../../domain/places.ts";
import type {
  AlertAbout,
  PlaceAlertRepository,
  PlacePresenceRepository,
  PlaceRepository,
  Presence,
} from "../../ports/place-repository.ts";
import {
  locationConnectionPlacePresence,
  locationOwnPlacePresence,
  locationPlaceAlerts,
  locationPlacePresence,
  locationPlaces,
} from "./schema.ts";

const placeColumns = {
  id: locationPlaces.id,
  name: locationPlaces.name,
  latitude: locationPlaces.latitude,
  longitude: locationPlaces.longitude,
  radiusM: locationPlaces.radiusM,
  icon: locationPlaces.icon,
  createdBy: locationPlaces.createdBy,
  connectionsMayKnow: locationPlaces.connectionsMayKnow,
};

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqlitePlaceRepository implements PlaceRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(familyId: string): readonly StoredPlace[] {
    return this.#db
      .select(placeColumns)
      .from(locationPlaces)
      .where(eq(locationPlaces.familyId, familyId))
      .all();
  }

  find(familyId: string, placeId: string): StoredPlace | undefined {
    return this.#db
      .select(placeColumns)
      .from(locationPlaces)
      .where(and(eq(locationPlaces.familyId, familyId), eq(locationPlaces.id, placeId)))
      .get();
  }

  add(familyId: string, place: StoredPlace, at: Date): void {
    this.#db
      .insert(locationPlaces)
      .values({ ...place, familyId, createdAt: at, updatedAt: at })
      .run();
  }

  change(familyId: string, place: StoredPlace, at: Date): void {
    const { name, latitude, longitude, radiusM, icon } = place;
    this.#db
      .update(locationPlaces)
      .set({ name, latitude, longitude, radiusM, icon, updatedAt: at })
      .where(and(eq(locationPlaces.familyId, familyId), eq(locationPlaces.id, place.id)))
      .run();
  }

  setConnectionsMayKnow(
    familyId: string,
    placeId: string,
    connectionsMayKnow: boolean,
    at: Date,
  ): void {
    this.#db
      .update(locationPlaces)
      .set({ connectionsMayKnow, updatedAt: at })
      .where(and(eq(locationPlaces.familyId, familyId), eq(locationPlaces.id, placeId)))
      .run();
  }

  delete(familyId: string, placeId: string): void {
    this.#db
      .delete(locationPlaceAlerts)
      .where(
        and(eq(locationPlaceAlerts.familyId, familyId), eq(locationPlaceAlerts.placeId, placeId)),
      )
      .run();
    this.#db
      .delete(locationPlacePresence)
      .where(
        and(
          eq(locationPlacePresence.familyId, familyId),
          eq(locationPlacePresence.placeId, placeId),
        ),
      )
      .run();
    this.#db
      .delete(locationOwnPlacePresence)
      .where(
        and(
          eq(locationOwnPlacePresence.familyId, familyId),
          eq(locationOwnPlacePresence.placeId, placeId),
        ),
      )
      .run();
    this.#db
      .delete(locationConnectionPlacePresence)
      .where(
        and(
          eq(locationConnectionPlacePresence.familyId, familyId),
          eq(locationConnectionPlacePresence.placeId, placeId),
        ),
      )
      .run();
    this.#db
      .delete(locationPlaces)
      .where(and(eq(locationPlaces.familyId, familyId), eq(locationPlaces.id, placeId)))
      .run();
  }
}

export class SqlitePlaceAlertRepository implements PlaceAlertRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  listOf(familyId: string, memberId: string): readonly PlaceAlert[] {
    return this.#db
      .select({
        placeId: locationPlaceAlerts.placeId,
        memberId: locationPlaceAlerts.subjectMemberId,
        onArrive: locationPlaceAlerts.onArrive,
        onLeave: locationPlaceAlerts.onLeave,
      })
      .from(locationPlaceAlerts)
      .where(
        and(eq(locationPlaceAlerts.familyId, familyId), eq(locationPlaceAlerts.memberId, memberId)),
      )
      .orderBy(locationPlaceAlerts.placeId, locationPlaceAlerts.subjectMemberId)
      .all();
  }

  replace(familyId: string, memberId: string, alerts: readonly PlaceAlert[]): void {
    this.#db
      .delete(locationPlaceAlerts)
      .where(
        and(eq(locationPlaceAlerts.familyId, familyId), eq(locationPlaceAlerts.memberId, memberId)),
      )
      .run();
    if (alerts.length === 0) return;
    this.#db
      .insert(locationPlaceAlerts)
      .values(
        alerts.map((alert) => ({
          familyId,
          memberId,
          placeId: alert.placeId,
          subjectMemberId: alert.memberId,
          onArrive: alert.onArrive,
          onLeave: alert.onLeave,
        })),
      )
      .run();
  }

  about(familyId: string, memberId: string): readonly AlertAbout[] {
    return this.#db
      .select({
        recipientId: locationPlaceAlerts.memberId,
        placeId: locationPlaceAlerts.placeId,
        onArrive: locationPlaceAlerts.onArrive,
        onLeave: locationPlaceAlerts.onLeave,
      })
      .from(locationPlaceAlerts)
      .where(
        and(
          eq(locationPlaceAlerts.familyId, familyId),
          eq(locationPlaceAlerts.subjectMemberId, memberId),
        ),
      )
      .all();
  }
}

export class SqlitePlacePresenceRepository implements PlacePresenceRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  of(familyId: string, memberId: string): readonly Presence[] {
    return this.#select(eq(locationPlacePresence.memberId, memberId), familyId);
  }

  replaceOf(familyId: string, memberId: string, presence: readonly Presence[]): void {
    this.#delete(eq(locationPlacePresence.memberId, memberId), familyId);
    this.#insert(familyId, presence);
  }

  inPlace(familyId: string, placeId: string): readonly Presence[] {
    return this.#select(eq(locationPlacePresence.placeId, placeId), familyId);
  }

  replaceInPlace(familyId: string, placeId: string, presence: readonly Presence[]): void {
    this.#delete(eq(locationPlacePresence.placeId, placeId), familyId);
    this.#insert(familyId, presence);
  }

  #select(which: SQL, familyId: string): readonly Presence[] {
    return this.#db
      .select({
        memberId: locationPlacePresence.memberId,
        placeId: locationPlacePresence.placeId,
        since: locationPlacePresence.since,
      })
      .from(locationPlacePresence)
      .where(and(eq(locationPlacePresence.familyId, familyId), which))
      .all();
  }

  #delete(which: SQL, familyId: string): void {
    this.#db
      .delete(locationPlacePresence)
      .where(and(eq(locationPlacePresence.familyId, familyId), which))
      .run();
  }

  #insert(familyId: string, presence: readonly Presence[]): void {
    if (presence.length === 0) return;
    this.#db
      .insert(locationPlacePresence)
      .values(presence.map((each) => ({ familyId, ...each })))
      .run();
  }
}
