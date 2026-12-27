import { followReminder, type Reminder, type TrackStep } from "../domain/reminders.ts";
import { covers } from "../domain/who-sees-whom.ts";
import type { ReminderNotice } from "../ports/location-notifications.ts";
import type { NamedLocationMember } from "../ports/members.ts";
import type { PlaceRepository } from "../ports/place-repository.ts";
import type { ReminderRepository } from "../ports/reminder-repository.ts";
import type { ViewerInterval } from "../ports/sharing-repository.ts";

/** What an upload brought to the member's two tracks, and who may read the shared one. */
export interface MemberMoved {
  readonly familyId: string;
  readonly member: NamedLocationMember;
  /** The steps of the own track, which only the member's reminders about themselves read. */
  readonly ownSteps: readonly TrackStep[];
  readonly sharedSteps: readonly TrackStep[];
  /** The members who see the member now. */
  readonly viewerIds: ReadonlySet<string>;
  /** When the member shared with each viewer, over the time of the shared steps. */
  readonly sharedWith: readonly ViewerInterval[];
}

/**
 * Follows the reminders about a member who moved (location 0011), inside the caller's transaction:
 * a one-time reminder is marked used in the transaction that detects the arrival, so it never comes
 * twice.
 */
export class FollowReminders {
  readonly #reminders: ReminderRepository;
  readonly #places: PlaceRepository;

  constructor(dependencies: {
    readonly reminders: ReminderRepository;
    readonly places: PlaceRepository;
  }) {
    this.#reminders = dependencies.reminders;
    this.#places = dependencies.places;
  }

  /** Stores where each reminder stands after the steps, and answers those that come, in order. */
  follow(moved: MemberMoved, now: Date): readonly ReminderNotice[] {
    const { familyId, member } = moved;
    if (moved.ownSteps.length === 0 && moved.sharedSteps.length === 0) return [];
    const reminders = this.#reminders.listSetAbout(familyId, member.memberId);
    if (reminders.length === 0) return [];
    const places = this.#places.list(familyId);
    return reminders.flatMap((reminder) => {
      const isOwn = reminder.ownerId === member.memberId;
      const { progress, cameAt } = followReminder(
        reminder,
        reminder,
        isOwn ? moved.ownSteps : moved.sharedSteps,
        { now, places, mayRead: isOwn ? () => true : sharedWithOwner(reminder, moved) },
      );
      if (cameAt !== null || progress.notYetToldPlaceId !== reminder.notYetToldPlaceId) {
        this.#reminders.saveProgress(familyId, reminder.id, progress);
      }
      if (cameAt === null) return [];
      return [
        {
          reminderId: reminder.id,
          ownerId: reminder.ownerId,
          text: reminder.text,
          when: reminder.when,
          aboutOwner: isOwn,
          memberName: member.displayName,
          placeName: cameAt.name,
        },
      ];
    });
  }
}

/** Whether the owner may read a position taken then: shared with them then, and still now. */
function sharedWithOwner(
  { ownerId }: Reminder,
  { viewerIds, sharedWith }: MemberMoved,
): (takenAt: Date) => boolean {
  if (!viewerIds.has(ownerId)) return () => false;
  const intervals = sharedWith.filter((interval) => interval.viewerId === ownerId);
  return (takenAt) => intervals.some((interval) => covers(interval, takenAt));
}
