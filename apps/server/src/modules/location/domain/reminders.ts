import { PRESENCE_MAX_ACCURACY_M, presenceAfter, type PresenceFix } from "./place-presence.ts";
import type { Place } from "./place-names.ts";
import type { PlaceIcon, StoredPlace } from "./places.ts";

/**
 * A member's own reminders at a place, and when they come (docs/location/reminders.md, location
 * 0011): pure rules over the positions of one track.
 */

const MINUTE_MS = 60 * 1000;

/** How old a position may be for a reminder to come with it; a starting value (location 0011). */
export const REMINDER_POSITION_MAX_AGE_MS = 30 * MINUTE_MS;

/**
 * How long before the reminder was set the position before an arrival may have been taken. An older
 * one says too little: the member may have been there all along.
 */
export const REMINDER_POSITION_BEFORE_SET_MS = 30 * MINUTE_MS;

/** The most reminders one member has set at a time; those that came already don't count. */
export const REMINDERS_SET_MAX = 100;

/** One saved place, or any with the icon, those added later included. */
export type ReminderPlace =
  | { readonly kind: "place"; readonly placeId: string }
  | { readonly kind: "any"; readonly icon: PlaceIcon };

/** What decides whether a reminder comes. */
export interface ReminderRule {
  readonly when: "arrive" | "leave";
  readonly place: ReminderPlace;
  readonly repeat: "once" | "every-time";
  /** When it was set, set again, or changed in what makes it come. */
  readonly setAt: Date;
}

export interface ReminderProgress {
  /** `came` for a one-time reminder that was used. */
  readonly status: "set" | "came";
  readonly lastCameAt: Date | null;
  /** The place of an arrival or a leave noticed but not yet told. */
  readonly notYetToldPlaceId: string | null;
}

/** A member's reminder as stored. */
export interface Reminder extends ReminderRule, ReminderProgress {
  readonly id: string;
  /** Whose it is: the only member who ever reads it. */
  readonly ownerId: string;
  /** Who arrives or leaves: the owner, or someone who shares with them. */
  readonly subjectId: string;
  readonly text: string;
  readonly link: ReminderLink | null;
}

/** A linked item, by its module and id alone (docs/modules/decisions/0017-links-as-built.md). */
export interface ReminderLink {
  readonly module: string;
  readonly itemId: string;
}

/** The web app's page of the reminder, which its notification opens. */
export function reminderPath(reminderId: string): string {
  return `/location/reminders/${encodeURIComponent(reminderId)}`;
}

/** A position that says where the member is, with the places it brought them to and from. */
export interface TrackStep {
  readonly recordedAt: Date;
  /** When the position before it was taken; null for the track's first. */
  readonly previousAt: Date | null;
  /** On the track's first position, the places it lies in: where the member is, not an arrival. */
  readonly arrived: readonly StoredPlace[];
  readonly left: readonly StoredPlace[];
}

export interface FollowedTrack {
  readonly inside: ReadonlySet<string>;
  readonly steps: readonly TrackStep[];
}

/**
 * The steps of the positions, oldest first, from the places the member was inside before them. One
 * too inaccurate to tell where they are makes no step.
 */
export function followTrack(
  insideBefore: ReadonlySet<string>,
  previousAt: Date | null,
  fixes: readonly (PresenceFix & { readonly recordedAt: Date })[],
  places: readonly StoredPlace[],
): FollowedTrack {
  let inside = insideBefore;
  let previous = previousAt;
  const steps: TrackStep[] = [];
  for (const fix of fixes) {
    if (fix.accuracyM > PRESENCE_MAX_ACCURACY_M) continue;
    const after = presenceAfter(inside, fix, places);
    steps.push({
      recordedAt: fix.recordedAt,
      previousAt: previous,
      arrived: storedOf(after.arrived, places),
      left: storedOf(after.left, places),
    });
    inside = after.inside;
    previous = fix.recordedAt;
  }
  return { inside, steps };
}

export interface ReminderFollowing {
  readonly now: Date;
  readonly places: readonly StoredPlace[];
  /**
   * Whether the reminder's owner may be told from a position taken then: always for one about
   * themselves, and only while the person shared with them for one about someone else.
   */
  readonly mayRead: (takenAt: Date) => boolean;
}

/** The reminder after the steps, and the place it comes for; null while it doesn't come. */
export interface FollowedReminder {
  readonly progress: ReminderProgress;
  readonly cameAt: StoredPlace | null;
}

/**
 * Follows a set reminder over the steps of one upload. An arrival or a leave it is about is first
 * remembered as not yet told, and dropped once the member left, or came back. What is left after
 * the newest position comes with it when it is recent enough, so a stop that was over before the
 * server heard of it never does.
 */
export function followReminder(
  rule: ReminderRule,
  before: ReminderProgress,
  steps: readonly TrackStep[],
  { now, places, mayRead }: ReminderFollowing,
): FollowedReminder {
  const newest = steps.at(-1);
  if (newest === undefined || before.status !== "set") return { progress: before, cameAt: null };
  const placeId = notYetToldAfter(rule, before.notYetToldPlaceId, steps, mayRead);
  const place = places.find((candidate) => candidate.id === placeId);
  // Nothing to tell, or the place was deleted or has another icon now, since it was noticed.
  if (place === undefined || !isPlaceOf(rule.place, place)) {
    return { progress: { ...before, notYetToldPlaceId: null }, cameAt: null };
  }
  if (!mayRead(newest.recordedAt) || !isRecent(newest.recordedAt, now)) {
    return { progress: { ...before, notYetToldPlaceId: place.id }, cameAt: null };
  }
  return {
    progress: {
      status: rule.repeat === "once" ? "came" : "set",
      lastCameAt: now,
      notYetToldPlaceId: null,
    },
    cameAt: place,
  };
}

/** The place of the arrival, or leave, that still holds after the steps and isn't told yet. */
function notYetToldAfter(
  rule: ReminderRule,
  before: string | null,
  steps: readonly TrackStep[],
  mayRead: (takenAt: Date) => boolean,
): string | null {
  let notYetTold = before;
  for (const step of steps) {
    const [awaited, opposite] =
      rule.when === "arrive" ? [step.arrived, step.left] : [step.left, step.arrived];
    if (opposite.some((place) => place.id === notYetTold)) notYetTold = null;
    const reached = awaited.find((place) => isPlaceOf(rule.place, place));
    if (reached !== undefined && countsFor(rule, step, mayRead)) notYetTold = reached.id;
  }
  return notYetTold;
}

export function isPlaceOf(reminderPlace: ReminderPlace, place: StoredPlace): boolean {
  return reminderPlace.kind === "place"
    ? reminderPlace.placeId === place.id
    : reminderPlace.icon === place.icon;
}

/**
 * Whether the step's arrival, or leave, happened since the reminder was set and in what its owner
 * may read. The position before it must be readable too: it says where the member was until then.
 */
function countsFor(
  rule: ReminderRule,
  { recordedAt, previousAt }: TrackStep,
  mayRead: (takenAt: Date) => boolean,
): boolean {
  return (
    previousAt !== null &&
    recordedAt > rule.setAt &&
    previousAt.getTime() >= rule.setAt.getTime() - REMINDER_POSITION_BEFORE_SET_MS &&
    mayRead(previousAt) &&
    mayRead(recordedAt)
  );
}

function isRecent(takenAt: Date, now: Date): boolean {
  return now.getTime() - takenAt.getTime() <= REMINDER_POSITION_MAX_AGE_MS;
}

function storedOf(changed: readonly Place[], places: readonly StoredPlace[]): StoredPlace[] {
  const ids = new Set(changed.map((place) => place.id));
  return places.filter((place) => ids.has(place.id));
}
