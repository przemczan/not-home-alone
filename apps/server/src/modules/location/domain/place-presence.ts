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

/** A position as the check reads it. */
export interface PresenceFix extends Point {
  readonly accuracyM: number;
}

/** Where the member is after a fix, and how that changed. */
export interface PresenceStep {
  /** The ids of the places the member is inside after the fix. */
  readonly inside: ReadonlySet<string>;
  readonly arrived: readonly Place[];
  readonly left: readonly Place[];
}

/**
 * The places the member is inside after the fix, from those they were inside before it. A fix less
 * accurate than {@link PRESENCE_MAX_ACCURACY_M} changes nothing. A place is entered once the fix
 * lies within its radius, and left only once it lies more than {@link PRESENCE_LEAVE_MARGIN_M}
 * past it. An id of a place that no longer exists is dropped without a leave.
 */
export function presenceAfter(
  insideBefore: ReadonlySet<string>,
  fix: PresenceFix,
  places: readonly Place[],
): PresenceStep {
  const inside = new Set<string>();
  const arrived: Place[] = [];
  const left: Place[] = [];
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
