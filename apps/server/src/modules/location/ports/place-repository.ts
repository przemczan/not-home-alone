import type { Place } from "../domain/place-names.ts";
import type { PlaceAlert, StoredPlace } from "../domain/places.ts";

/** The family's places as place names read them. */
export interface PlaceList {
  list(familyId: string): readonly Place[];
}

/** The family's places, `location_places`. */
export interface PlaceRepository extends PlaceList {
  /** Every place of the family, in no particular order. */
  list(familyId: string): readonly StoredPlace[];
  /** The place, or undefined for an unknown or deleted one. */
  find(familyId: string, placeId: string): StoredPlace | undefined;
  add(familyId: string, place: StoredPlace, at: Date): void;
  /** Sets the place's name, pin, radius and icon as given; its tick for connections stays. */
  change(familyId: string, place: StoredPlace, at: Date): void;
  /** Ticks or unticks the place for connections. */
  setConnectionsMayKnow(
    familyId: string,
    placeId: string,
    connectionsMayKnow: boolean,
    at: Date,
  ): void;
  /** Deletes the place with everyone's alerts for it and everyone's presence in it. */
  delete(familyId: string, placeId: string): void;
}

/** An alert as the member it is about reads it: who is told, and when. */
export interface AlertAbout {
  /** Who is told. */
  readonly recipientId: string;
  readonly placeId: string;
  readonly onArrive: boolean;
  readonly onLeave: boolean;
}

/** Each member's arrive and leave alerts, `location_place_alerts`. */
export interface PlaceAlertRepository {
  /** The member's own alerts, the ones they are told by. */
  listOf(familyId: string, memberId: string): readonly PlaceAlert[];
  /** Replaces the member's own alerts with these. */
  replace(familyId: string, memberId: string, alerts: readonly PlaceAlert[]): void;
  /** Every member's alerts about the member. */
  about(familyId: string, memberId: string): readonly AlertAbout[];
}

/** A member inside a place, and since when: their position's time. */
export interface Presence {
  readonly memberId: string;
  readonly placeId: string;
  readonly since: Date;
}

/** The places each member is inside now, `location_place_presence`. */
export interface PlacePresenceRepository {
  /** The places the member is inside now. */
  of(familyId: string, memberId: string): readonly Presence[];
  /** Makes these the places the member is inside now. */
  replaceOf(familyId: string, memberId: string, presence: readonly Presence[]): void;
  /** Every member inside the place now. */
  inPlace(familyId: string, placeId: string): readonly Presence[];
  /** Makes these the members inside the place now. */
  replaceInPlace(familyId: string, placeId: string, presence: readonly Presence[]): void;
}
