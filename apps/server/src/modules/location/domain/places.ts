import { InvalidPlaceAlerts } from "./errors.ts";
import type { Place } from "./place-names.ts";

/**
 * The family's places and each member's arrive and leave alerts (docs/location/places.md,
 * location 0009).
 */

/** The icons a place can show, as the contract names them; `pin` by default. */
export type PlaceIcon =
  "pin" | "home" | "family-home" | "school" | "work" | "sport" | "swimming" | "shopping";

/** A place as stored: every member with view or edit sees it. */
export interface StoredPlace extends Place {
  readonly icon: PlaceIcon;
  /** The member who added it; a removed member's id stays. */
  readonly createdBy: string;
  /** Whether a Parent marked it as the family's Home, at most one place; its icon doesn't count. */
  readonly isHome: boolean;
}

/** The fields a change sets; one left out stays as it is. */
export interface PlaceChange {
  readonly name?: string | undefined;
  readonly latitude?: number | undefined;
  readonly longitude?: number | undefined;
  readonly radiusM?: number | undefined;
  readonly icon?: PlaceIcon | undefined;
}

/** Who asks to delete a place. */
export interface PlaceDeleter {
  readonly memberId: string;
  readonly role: "parent" | "child";
  readonly isAdmin: boolean;
}

/** One of a member's alerts: who they are told about, at which place, on arriving or leaving. */
export interface PlaceAlert {
  readonly placeId: string;
  /** The member they are told about. */
  readonly memberId: string;
  readonly onArrive: boolean;
  readonly onLeave: boolean;
}

/** The most characters a link's title holds (docs/modules/decisions/0017-links-as-built.md). */
const LINK_TITLE_MAX_LENGTH = 200;

/** The web app's page of the place, which opens the map at it. */
export function placePath(placeId: string): string {
  return `/location/places/${encodeURIComponent(placeId)}`;
}

/** Deleting a place is for its creator, a Parent or an admin (docs/modules/decisions/0011). */
export function mayDeletePlace(place: StoredPlace, deleter: PlaceDeleter): boolean {
  return place.createdBy === deleter.memberId || deleter.role === "parent" || deleter.isAdmin;
}

/** The place with the change's fields set. */
export function changedPlace(place: StoredPlace, change: PlaceChange): StoredPlace {
  return {
    ...place,
    name: change.name ?? place.name,
    latitude: change.latitude ?? place.latitude,
    longitude: change.longitude ?? place.longitude,
    radiusM: change.radiusM ?? place.radiusM,
    icon: change.icon ?? place.icon,
  };
}

/** Whether the change moves the place's edge, so who is inside it may change. */
export function movesTheEdge(place: StoredPlace, changed: StoredPlace): boolean {
  return (
    place.latitude !== changed.latitude ||
    place.longitude !== changed.longitude ||
    place.radiusM !== changed.radiusM
  );
}

/** The places by name, as the list and search show them. */
export function byName<Each extends Place>(places: readonly Each[]): readonly Each[] {
  return places.toSorted(
    (a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id),
  );
}

/** The places whose name holds the query, whatever the case, by name. */
export function placesMatching<Each extends Place>(
  places: readonly Each[],
  query: string,
): readonly Each[] {
  const words = query.trim().toLocaleLowerCase();
  if (words === "") return [];
  return byName(places.filter((place) => place.name.toLocaleLowerCase().includes(words)));
}

/** The place's title as a link or a search result shows it. */
export function placeTitle(place: Place): string {
  return place.name.slice(0, LINK_TITLE_MAX_LENGTH);
}

/**
 * The alerts as stored: one with neither arrive nor leave on is the same as none, so it is left
 * out. Throws `InvalidPlaceAlerts` when a place and a person are named twice.
 */
export function alertsToStore(alerts: readonly PlaceAlert[]): readonly PlaceAlert[] {
  const seen = new Set<string>();
  for (const alert of alerts) {
    const key = JSON.stringify([alert.placeId, alert.memberId]);
    if (seen.has(key)) throw new InvalidPlaceAlerts("A place and a person are named twice.");
    seen.add(key);
  }
  return alerts.filter((alert) => alert.onArrive || alert.onLeave);
}
