/**
 * Positions and history (docs/location/data.md#history, location 0004 and 0006): pure rules over
 * the fixes a phone uploads, the family's history setting and what the phone reports of itself.
 */

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/**
 * How far ahead of the server's clock a fix may be, for phones whose clocks run a little fast;
 * one further ahead would hold `location_latest` until that time.
 */
export const FUTURE_TOLERANCE_MS = 5 * MINUTE_MS;

/** How long without a new position counts as a Child's location going off (location 0002). */
export const LOCATION_OFF_AFTER_MS = 2 * 60 * MINUTE_MS;

/** The same for a position whose phone said it stays silent until it moves, as a resting iPhone does. */
export const SILENT_AT_REST_OFF_AFTER_MS = 24 * 60 * MINUTE_MS;

/** How the phone was collecting when it took the fix (location 0006). */
export type PositionMode = "still" | "moving" | "live";

/** Why one position is refused on its own. */
export type PositionRefusal =
  | "latitude-out-of-range"
  | "longitude-out-of-range"
  | "too-old"
  | "from-the-future"
  | "not-sharing";

/** What a phone reports of its own location: fine, location turned off, or the permission revoked. */
export type PhoneState = "ok" | "location-off" | "permission-revoked";

/** A member's location as a viewer's map shows it. */
export type MemberLocationState = "sharing" | "paused" | "not-sharing" | "location-off";

/** One fix a phone took, as stored. */
export interface Position {
  /** The phone's UUID, so a resent position is ignored. */
  readonly id: string;
  readonly memberId: string;
  readonly recordedAt: Date;
  readonly receivedAt: Date;
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracyM: number;
  readonly mode: PositionMode;
  /** Whether the phone was moving then, which `live` doesn't tell; null when it didn't say. */
  readonly moving: boolean | null;
  /**
   * Whether the phone sends nothing more until it moves, so its silence is expected; null when it
   * didn't say. Kept with the newest position alone, so null in the history.
   */
  readonly silentAtRest: boolean | null;
  readonly batteryPercent: number | null;
}

/** The newest state a member's phone reported of its own location, and when. */
export interface PhoneStateReport {
  readonly state: PhoneState;
  readonly at: Date;
}

/** What of the newest position says when the phone has been silent for too long. */
export type LastHeard = Pick<Position, "recordedAt" | "silentAtRest">;

/** Why a Child's location counts as off: what the phone reported, or no position for too long. */
export type LocationOffReason = Exclude<PhoneState, "ok"> | "no-position";

/** Why the position is refused on its own, or null to store it. */
export function refusalOf(
  position: Pick<Position, "recordedAt" | "latitude" | "longitude">,
  now: Date,
  historyDays: number,
): PositionRefusal | null {
  if (!(Math.abs(position.latitude) <= 90)) return "latitude-out-of-range";
  if (!(Math.abs(position.longitude) <= 180)) return "longitude-out-of-range";
  if (position.recordedAt.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) return "from-the-future";
  // With no history kept, a late position is still the newest one when nothing newer came.
  if (historyDays >= 1 && position.recordedAt < historyStart(now, historyDays)) return "too-old";
  return null;
}

/** The oldest moment the family's history keeps; `now` itself with none kept. */
export function historyStart(now: Date, historyDays: number): Date {
  return new Date(now.getTime() - historyDays * DAY_MS);
}

/** The position taken last, or undefined for none. */
export function newestOf(positions: readonly Position[]): Position | undefined {
  let newest: Position | undefined;
  for (const position of positions) {
    if (newest === undefined || position.recordedAt > newest.recordedAt) newest = position;
  }
  return newest;
}

/**
 * Why the member's location is off now, or null while it isn't: the phone reported location off or
 * the permission revoked and sent no newer position since, or the newest position is too old
 * (`locationOffAt`).
 * A member who never sent a position and reported nothing isn't off: their sharing hasn't started.
 */
export function locationOffReason(
  latest: LastHeard | undefined,
  phone: PhoneStateReport | null,
  now: Date,
): LocationOffReason | null {
  if (phone !== null && phone.state !== "ok") {
    if (latest === undefined || latest.recordedAt <= phone.at) return phone.state;
  }
  if (latest === undefined) return null;
  return now >= locationOffAt(latest) ? "no-position" : null;
}

/** When the member's location counts as off for want of a new position. */
export function locationOffAt({ recordedAt, silentAtRest }: LastHeard): Date {
  const wait = silentAtRest === true ? SILENT_AT_REST_OFF_AFTER_MS : LOCATION_OFF_AFTER_MS;
  return new Date(recordedAt.getTime() + wait);
}
