import type { Point } from "../domain/place-names.ts";
import type { Reminder, ReminderProgress } from "../domain/reminders.ts";

/** The members' own reminders, `location_reminders`; a deleted one is read by `restore` alone. */
export interface ReminderRepository {
  /** The owner's reminder, or undefined for an unknown or deleted one, or another member's. */
  find(familyId: string, ownerId: string, reminderId: string): Reminder | undefined;
  /** Every reminder of the owner's, in no particular order. */
  listOf(familyId: string, ownerId: string): readonly Reminder[];
  /** Every member's reminders about the member that are set: those that may still come. */
  listSetAbout(familyId: string, subjectId: string): readonly Reminder[];
  add(familyId: string, reminder: Reminder): void;
  change(familyId: string, reminder: Reminder): void;
  saveProgress(familyId: string, reminderId: string, progress: ReminderProgress): void;
  /** Deletes the owner's reminder, which `restore` can bring back; false when there was none. */
  delete(familyId: string, ownerId: string, reminderId: string, at: Date): boolean;
  /** Brings back the owner's deleted reminder; false when there was none. */
  restore(familyId: string, ownerId: string, reminderId: string): boolean;
  /** Forgets every arrival at the place, or leave of it, not yet told. */
  forgetNotYetToldAt(familyId: string, placeId: string): void;
  /** Forgets every arrival and leave of the member not yet told, whoever's reminder it is. */
  forgetNotYetToldOf(familyId: string, subjectId: string): void;
  /** Forgets those of the member's reminders about themselves alone. */
  forgetOwnNotYetTold(familyId: string, memberId: string): void;
  /** Removes for good those deleted, or used, before these moments, and answers their ids. */
  remove(
    familyId: string,
    before: { readonly deleted: Date; readonly came: Date },
  ): readonly string[];
}

/** A private track's newest position. */
export interface TrackPosition extends Point {
  readonly memberId: string;
  readonly recordedAt: Date;
  readonly accuracyM: number;
  readonly silentAtRest: boolean | null;
}

/**
 * A track of each member that no family member ever reads: the own reminders' one
 * (docs/location/decisions/0011-reminders-at-a-place.md), or the one connections are told from
 * (docs/integrations/decisions/0008-places-for-connections.md#the-own-track). Neither reads the
 * other's.
 */
export interface PrivateTrackRepository {
  latestOf(familyId: string, memberId: string): TrackPosition | undefined;
  listLatest(familyId: string): readonly TrackPosition[];
  saveLatest(familyId: string, position: TrackPosition): void;
  /** The ids of the places the member is inside. */
  insideOf(familyId: string, memberId: string): ReadonlySet<string>;
  replaceInsideOf(familyId: string, memberId: string, placeIds: ReadonlySet<string>): void;
  /** The ids of the members inside the place. */
  membersInside(familyId: string, placeId: string): ReadonlySet<string>;
  replaceMembersInside(familyId: string, placeId: string, memberIds: ReadonlySet<string>): void;
  clear(familyId: string, memberId: string): void;
}

/** "Use my location for my own reminders", `location_own_reminder_consents`. */
export interface OwnReminderConsentRepository {
  /** Since when the member's switch is on; null while it is off. */
  onSince(familyId: string, memberId: string): Date | null;
  switchOn(familyId: string, memberId: string, at: Date): void;
  switchOff(familyId: string, memberId: string): void;
}

/** What one app session reported of sending for own reminders and for connections. */
export interface ReminderPhone {
  readonly sessionId: string;
  readonly memberId: string;
  readonly canSend: boolean;
  /** Whether the server's last answer told it to send. */
  readonly toldToSend: boolean;
  /** The same two for connections. */
  readonly canSendForConnections: boolean;
  readonly toldToSendForConnections: boolean;
}

/** What the server's answer told a phone to send for. */
export interface ToldToSend {
  readonly ownReminders: boolean;
  readonly connections: boolean;
}

/** The app sessions that can send beside sharing, `location_reminder_phones`. */
export interface ReminderPhoneRepository {
  list(familyId: string): readonly ReminderPhone[];
  save(familyId: string, phone: ReminderPhone): void;
  /** Records what the session was told; false when it reported nothing, or was told the same. */
  told(familyId: string, sessionId: string, toSend: ToldToSend): boolean;
  delete(familyId: string, sessionIds: readonly string[]): void;
}
