import { locationOffReason, type PhoneStateReport, type Position } from "./positions.ts";
import type { PlaceTransitionKind } from "./place-presence.ts";
import {
  canShare,
  isChildWithoutControl,
  ownSharingState,
  type LocationMember,
  type MemberSharing,
} from "./who-sees-whom.ts";

/**
 * Whether a member is home, as connections such as Home Assistant are told it, for the members who
 * chose to share it (docs/integrations/home-assistant.md#home-or-away).
 */

/** Why connections are told `unknown`, as the contract names it; never told to them. */
export type HomeOrAwayUnknownReason =
  | "not-sharing"
  | "paused"
  | "shares-with-nobody"
  | "no-home"
  | "location-off"
  | "no-recent-position"
  | "position-not-precise";

export type HomeOrAwayNow =
  | { readonly state: "home" | "away"; readonly unknownBecause: null }
  | { readonly state: "unknown"; readonly unknownBecause: HomeOrAwayUnknownReason };

/** What is known of where the member is. */
export interface Whereabouts {
  readonly latest: Pick<Position, "recordedAt"> | undefined;
  readonly phone: PhoneStateReport | null;
  /** Their newest position against Home: `unsure` for one too inaccurate to say they are out. */
  readonly home: "inside" | "outside" | "unsure" | "not-marked";
}

/** An older arrival or leave changes the state silently, so a late one opens no door. */
export const HOME_EVENT_MAX_AGE_MS = 30 * 60 * 1000;

/** The first reason that holds for `unknown`, or whether the member is inside Home. */
export function homeOrAwayOf(
  member: LocationMember,
  sharing: MemberSharing,
  family: readonly LocationMember[],
  { latest, phone, home }: Whereabouts,
  now: Date,
): HomeOrAwayNow {
  const reason =
    sharingReason(member, sharing, family, now) ??
    (home === "not-marked" ? "no-home" : positionReason(latest, phone, now));
  if (reason !== null) return { state: "unknown", unknownBecause: reason };
  if (home === "unsure") return { state: "unknown", unknownBecause: "position-not-precise" };
  return { state: home === "inside" ? "home" : "away", unknownBecause: null };
}

function sharingReason(
  member: LocationMember,
  sharing: MemberSharing,
  family: readonly LocationMember[],
  now: Date,
): HomeOrAwayUnknownReason | null {
  if (!canShare(member)) return "not-sharing";
  const state = ownSharingState(member, sharing, family, now);
  if (state === "on") return null;
  if (state === "paused") return "paused";
  // A Child without control has no stop of their own, so nobody seeing them is all it can be.
  const mayStop = !isChildWithoutControl(member, sharing.settings);
  return mayStop && sharing.settings.stopped ? "not-sharing" : "shares-with-nobody";
}

function positionReason(
  latest: Whereabouts["latest"],
  phone: PhoneStateReport | null,
  now: Date,
): HomeOrAwayUnknownReason | null {
  const off = locationOffReason(latest, phone, now);
  if (off !== null && off !== "no-position") return "location-off";
  return latest === undefined || off !== null ? "no-recent-position" : null;
}

/** Whether at least one member shares it and every one of them is away: one `unknown` may be home. */
export function isEveryoneOut(
  sharers: readonly { readonly state: HomeOrAwayNow["state"] }[],
): boolean {
  return sharers.length > 0 && sharers.every(({ state }) => state === "away");
}

/** A member's arrival at Home or leave of it, at the time of its position. */
export interface HomeTransition {
  readonly kind: PlaceTransitionKind;
  readonly at: Date;
}

/** The last moment an event may tell of a position taken `at`, to a reconnecting connection too. */
export function homeEventEnd(at: Date): Date {
  return new Date(at.getTime() + HOME_EVENT_MAX_AGE_MS);
}

/** Whether the transition is new enough to tell of. */
export function isRecentHomeTransition({ at }: HomeTransition, now: Date): boolean {
  return now <= homeEventEnd(at);
}

/**
 * What a batch of positions comes to, oldest first: arrivals and leaves alternate, so it changed
 * where the member is only when the first and the last are the same. Undefined for no change.
 */
export function netHomeTransition(
  transitions: readonly HomeTransition[],
): HomeTransition | undefined {
  const last = transitions.at(-1);
  return last !== undefined && transitions[0]?.kind === last.kind ? last : undefined;
}
