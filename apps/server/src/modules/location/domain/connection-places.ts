import { isClearlyOutside, mayBeInside, type PresenceFix } from "./place-presence.ts";
import type { Place } from "./place-names.ts";
import type { StoredPlace } from "./places.ts";
import { locationOffReason, type LastHeard, type PhoneStateReport } from "./positions.ts";
import type { TrackStep } from "./reminders.ts";
import type { SharingInterval } from "./who-sees-whom.ts";

/**
 * Which ticked places a member is at, as connections such as Home Assistant are told it, for the
 * members who chose it (docs/integrations/decisions/0008-places-for-connections.md).
 */

export type AtPlaceState = "at" | "not-at" | "unknown";

/** Why every place is `unknown`, as the contract names it; never told to connections. */
export type UnknownReason =
  | "no-place-ticked"
  | "view-only"
  | "not-sharing"
  | PhoneNotSending
  | "location-off"
  | "no-recent-position";

/** Why no phone of a member who doesn't share sends for connections. */
export type PhoneNotSending = "no-app" | "app-too-old" | "waiting-for-phone";

export interface WhatIsKnown {
  readonly isAnyPlaceTicked: boolean;
  /** Whether their permission on Location lets them send. */
  readonly canSend: boolean;
  /** Whether their location is On, whoever sees them. */
  readonly isOn: boolean;
  /** Whether someone sees them now. */
  readonly isSharing: boolean;
  /** Whether their yes also covers On with nobody. */
  readonly withoutSharing: boolean;
  /** Null when a phone of theirs was told to send for connections. */
  readonly phoneNotSending: PhoneNotSending | null;
  readonly latest: LastHeard | undefined;
  readonly phone: PhoneStateReport | null;
}

/** The first reason that makes every place `unknown`; null when each place says for itself. */
export function unknownReason(known: WhatIsKnown, now: Date): UnknownReason | null {
  if (!known.isAnyPlaceTicked) return "no-place-ticked";
  if (!known.canSend) return "view-only";
  if (!known.isOn) return "not-sharing";
  if (!known.isSharing) {
    if (!known.withoutSharing) return "not-sharing";
    if (known.phoneNotSending !== null) return known.phoneNotSending;
  }
  const off = locationOffReason(known.latest, known.phone, now);
  if (off !== null && off !== "no-position") return "location-off";
  return known.latest === undefined || off !== null ? "no-recent-position" : null;
}

/** An app session of the member's, by what it reported and was told. */
export interface ConnectionPhone {
  readonly canSendForConnections: boolean;
  readonly toldToSendForConnections: boolean;
}

/** What keeps the member's phones, those with a live app session, from sending for connections. */
export function phoneNotSending(
  liveSessions: number,
  reported: readonly ConnectionPhone[],
): PhoneNotSending | null {
  if (liveSessions === 0) return "no-app";
  if (!reported.some((phone) => phone.canSendForConnections)) return "app-too-old";
  return reported.some((phone) => phone.toldToSendForConnections) ? null : "waiting-for-phone";
}

/**
 * Whether the member is at the place by their newest position. One too inaccurate to tell is
 * `unknown`, never `not-at`, so nobody switches the heating off on a guess.
 */
export function stateAtPlace(latest: PresenceFix, isInside: boolean, place: Place): AtPlaceState {
  // An approximate position never ends a presence, but one far away does say they aren't there.
  if (isInside && !isClearlyOutside(latest, place)) return "at";
  return mayBeInside(latest, place) ? "unknown" : "not-at";
}

/** An older arrival or leave changes the state silently, so a late one opens no door. */
const EVENT_MAX_AGE_MS = 30 * 60 * 1000;

/** The last moment an event may tell of a position taken `at`, to a reconnecting connection too. */
export function connectionEventEnd(at: Date): Date {
  return new Date(at.getTime() + EVENT_MAX_AGE_MS);
}

/** An arrival at a ticked place or a leave of it, at the time of its position. */
export interface TickedPlaceTransition {
  readonly kind: "arrived" | "left";
  readonly placeId: string;
  readonly at: Date;
}

/**
 * What connections hear of the steps, oldest first, each step's leaving before its arriving. The
 * first position after sending starts only says where the member is, so it tells nothing.
 */
export function transitionsToTell(
  steps: readonly TrackStep[],
  now: Date,
): readonly TickedPlaceTransition[] {
  return steps
    .filter(
      ({ previousAt, recordedAt }) => previousAt !== null && now <= connectionEventEnd(recordedAt),
    )
    .flatMap(({ left, arrived, recordedAt: at }) => [
      ...tickedIdsOf(left).map((placeId) => ({ kind: "left" as const, placeId, at })),
      ...tickedIdsOf(arrived).map((placeId) => ({ kind: "arrived" as const, placeId, at })),
    ]);
}

function tickedIdsOf(places: readonly StoredPlace[]): readonly string[] {
  return places.filter((place) => place.connectionsMayKnow).map((place) => place.id);
}

/** Whether the intervals together cover every moment from `from` to `to`, both included. */
export function coverThroughout(
  intervals: readonly SharingInterval[],
  from: Date,
  to: Date,
): boolean {
  let coveredTo = from;
  for (const interval of intervals.toSorted((a, b) => a.from.getTime() - b.from.getTime())) {
    if (interval.from > coveredTo) return false;
    if (interval.to === null || interval.to > to) return true;
    if (interval.to > coveredTo) coveredTo = interval.to;
  }
  return false;
}
