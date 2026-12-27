import { LOCATION_MODULE_KEY } from "@nothomealone/contracts";

// Plain strings: the router's types know the platform's routes alone (src/router.tsx), so a
// surface's own paths can't be checked at build time anyway.

/** The family map, the Map tab. */
export const mapPath: string = `/${LOCATION_MODULE_KEY}`;

/** The member's own sharing settings, the Sharing tab. */
export const sharingPath: string = `${mapPath}/sharing`;

/** The family's Location settings: history kept and the map. Admins only. */
export const locationSettingsPath: string = `${mapPath}/settings`;

/** The family's places, the Places tab. */
export const placesPath: string = `${mapPath}/places`;

/** Adding a place by its pin. */
export const newPlacePath: string = `${placesPath}/new`;

/**
 * A place on the map with the caller's alerts for it: what the server's link target, search
 * results and arrive and leave notifications open.
 */
export function placeHref(placeId: string): string {
  return `${placesPath}/${encodeURIComponent(placeId)}`;
}

/** Changing a place's name, pin or radius. */
export function editPlaceHref(placeId: string): string {
  return `${placeHref(placeId)}/edit`;
}

/** The member's own reminders at a place, the Reminders tab. */
export const remindersPath: string = `${mapPath}/reminders`;

/** A reminder open over the list: what its notification opens. */
export function reminderHref(reminderId: string): string {
  return `${remindersPath}/${encodeURIComponent(reminderId)}`;
}

/** What the map shows: `?member=` the member whose card is open. */
export interface MapSearch {
  readonly member?: string;
}

/** The map with a member's card open, as a Today card row opens it. */
export function memberOnMapHref(memberId: string): string {
  return `${mapPath}?${new URLSearchParams({ member: memberId }).toString()}`;
}

/** Reads `?member=`; anything else is left out, so the map opens on its list. */
export function validateMapSearch(search: Record<string, unknown>): MapSearch {
  const member = search["member"];
  return typeof member === "string" && member !== "" ? { member } : {};
}

/** Which day a member's history shows: `?day=` `YYYY-MM-DD` on the viewer's clock; today when left out. */
export interface HistorySearch {
  readonly day?: string;
}

/** A member's path for a day; today when no day is given. */
export function historyHref(memberId: string, day?: string): string {
  const path = `${mapPath}/members/${encodeURIComponent(memberId)}/history`;
  return day === undefined ? path : `${path}?${new URLSearchParams({ day }).toString()}`;
}

/** Reads `?day=`; anything else is left out, so history opens on today. */
export function validateHistorySearch(search: Record<string, unknown>): HistorySearch {
  const day = search["day"];
  return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? { day } : {};
}
