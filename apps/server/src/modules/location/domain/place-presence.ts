import { distanceInMetres, type Place, type Point } from "./place-names.ts";

/**
 * Which places a member is inside, checked on the server from the positions their phone sends
 * (docs/location/places.md, location 0009): a member is inside a place while their newest position
 * is, and arriving and leaving are the changes.
 *
 * Both constants are starting values, to be tuned on real positions as location 0003's intervals
 * are.
 */

/** A fix less accurate than this, in metres, says too little to change where the member is. */
export const PRESENCE_MAX_ACCURACY_M = 250;

/**
 * How far past a place's radius, in metres, a fix must lie before the member has left it, so a
 * member standing at the edge doesn't arrive and leave with every fix.
 */
export const PRESENCE_LEAVE_MARGIN_M = 50;

export type PlaceTransitionKind = "arrived" | "left";

/** A position as the check reads it. */
export interface PresenceFix extends Point {
  readonly accuracyM: number;
}

/** Where the member is after a fix, and how that changed. */
export interface PresenceStep<Each extends Place> {
  /** The ids of the places the member is inside after the fix. */
  readonly inside: ReadonlySet<string>;
  readonly arrived: readonly Each[];
  readonly left: readonly Each[];
}

/**
 * The places the member is inside after the fix, from those they were inside before it. A fix less
 * accurate than {@link PRESENCE_MAX_ACCURACY_M} changes nothing. A place is entered once the fix
 * lies within its radius, and left only once it lies more than {@link PRESENCE_LEAVE_MARGIN_M}
 * past it. An id of a place that no longer exists is dropped without a leave.
 */
export function presenceAfter<Each extends Place>(
  insideBefore: ReadonlySet<string>,
  fix: PresenceFix,
  places: readonly Each[],
): PresenceStep<Each> {
  const inside = new Set<string>();
  const arrived: Each[] = [];
  const left: Each[] = [];
  for (const place of places) {
    const wasInside = insideBefore.has(place.id);
    const isInside = staysInside(wasInside, fix, place);
    if (isInside) inside.add(place.id);
    if (isInside && !wasInside) arrived.push(place);
    if (!isInside && wasInside) left.push(place);
  }
  return { inside, arrived, left };
}

/** Whether the member is inside the place after the fix, from whether they were before it. */
export function staysInside(wasInside: boolean, fix: PresenceFix, place: Place): boolean {
  if (fix.accuracyM > PRESENCE_MAX_ACCURACY_M) return wasInside;
  const distanceM = distanceInMetres(fix, place);
  if (wasInside) return distanceM <= place.radiusM + PRESENCE_LEAVE_MARGIN_M;
  return distanceM <= place.radiusM;
}

/**
 * Whether the fix is too inaccurate to place the member, who isn't known to be inside, outside the
 * place: a phone that gives its approximate location alone never enters one.
 */
export function mayBeInside(fix: PresenceFix, place: Place): boolean {
  if (fix.accuracyM <= PRESENCE_MAX_ACCURACY_M) return false;
  return distanceInMetres(fix, place) <= place.radiusM + fix.accuracyM;
}

/** Whether the fix is outside the place, its margin included, however inaccurate it is. */
export function isClearlyOutside(fix: PresenceFix, place: Place): boolean {
  return distanceInMetres(fix, place) > place.radiusM + PRESENCE_LEAVE_MARGIN_M + fix.accuracyM;
}
