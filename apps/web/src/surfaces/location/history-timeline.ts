import type { HistoryPosition } from "@nothomealone/contracts";

/*
 * A day's path as the history's timeline tells it (1.4). The server gives positions only; the
 * stops and gaps are read from them, simply:
 *
 * - A stop: positions that stay within STOP_RADIUS_M of the first of them for STOP_MIN_MS or
 *   longer, as the phone itself counts a stop before it goes still
 *   (docs/location/decisions/0003-android-collection.md). "Stopped" at its first position,
 *   "Moving again" at the first one outside it.
 * - A gap: two positions further apart in time than GAP_MIN_MS. A still phone still sends every
 *   15 minutes, so a longer silence is a time the member didn't share with the viewer (a pause,
 *   "Not sharing", or sharing with others only), or a phone that was off. A gap also ends a stop.
 */

/** The phone's own still radius. */
const STOP_RADIUS_M = 100;

/** How long the phone waits within that radius before it counts as still. */
const STOP_MIN_MS = 5 * 60_000;

/** Three missed fixes of still mode, which takes one every 15 minutes. */
const GAP_MIN_MS = 45 * 60_000;

const EARTH_RADIUS_M = 6_371_000;

export type TimelineEntry =
  | {
      readonly kind: "newest" | "first" | "stopped" | "moving-again";
      readonly at: string;
    }
  | { readonly kind: "gap"; readonly from: string; readonly to: string };

type PositionKind = Exclude<TimelineEntry["kind"], "gap">;

/** The distance between two positions along the Earth's surface, in metres. */
function distanceM(
  a: Pick<HistoryPosition, "latitude" | "longitude">,
  b: Pick<HistoryPosition, "latitude" | "longitude">,
): number {
  const radians = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * radians;
  const dLng = (b.longitude - a.longitude) * radians;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

const msOf = (position: HistoryPosition): number => new Date(position.recordedAt).getTime();

/**
 * The timeline of a day's positions, given oldest first, as the server answers them: newest
 * first. One position carries one line at most: the newest and the first win over a stop.
 */
export function timelineOf(positions: readonly HistoryPosition[]): readonly TimelineEntry[] {
  const kinds = new Map<number, PositionKind>();
  const gapsAfter = new Map<number, { from: string; to: string }>();

  let runStart = 0;
  for (let index = 1; index <= positions.length; index += 1) {
    const previous = positions[index - 1];
    const start = positions[runStart];
    if (previous === undefined || start === undefined) break;
    const position = positions[index];
    const gap = position !== undefined && msOf(position) - msOf(previous) > GAP_MIN_MS;
    const left = position === undefined || gap || distanceM(start, position) > STOP_RADIUS_M;
    if (!left) continue;
    if (msOf(previous) - msOf(start) >= STOP_MIN_MS) {
      kinds.set(runStart, "stopped");
      if (position !== undefined && !gap) kinds.set(index, "moving-again");
    }
    if (gap) gapsAfter.set(index - 1, { from: previous.recordedAt, to: position.recordedAt });
    runStart = index;
  }
  if (positions.length > 0) {
    kinds.set(0, "first");
    kinds.set(positions.length - 1, "newest");
  }

  const entries: TimelineEntry[] = [];
  positions.forEach((position, index) => {
    const kind = kinds.get(index);
    if (kind !== undefined) entries.push({ kind, at: position.recordedAt });
    const gap = gapsAfter.get(index);
    if (gap !== undefined) entries.push({ kind: "gap", ...gap });
  });
  return entries.toReversed();
}
