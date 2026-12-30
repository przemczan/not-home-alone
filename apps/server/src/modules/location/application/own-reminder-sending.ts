import {
  isChildWithoutControl,
  laterOf,
  onSince,
  type LocationMember,
  type MemberSharing,
} from "../domain/who-sees-whom.ts";
import type { ReminderRepository } from "../ports/reminder-repository.ts";

/**
 * Whether a member's location is used for their own reminders (location 0012): while it is On and a
 * reminder about themselves is set.
 */
export class OwnReminderSending {
  readonly #reminders: Pick<ReminderRepository, "listSetAbout">;

  constructor(dependencies: { readonly reminders: Pick<ReminderRepository, "listSetAbout"> }) {
    this.#reminders = dependencies.reminders;
  }

  /** Since when positions count for the own track, or null while nothing is to be on it. */
  trackSince(
    familyId: string,
    member: LocationMember,
    sharing: MemberSharing,
    now: Date,
  ): Date | null {
    const since = onSince(member, sharing, now);
    if (since === null) return null;
    const setAt = this.#reminders
      .listSetAbout(familyId, member.memberId)
      .filter((reminder) => reminder.ownerId === member.memberId)
      .map((reminder) => reminder.setAt.getTime());
    return setAt.length === 0 ? null : laterOf(since, new Date(Math.min(...setAt)));
  }

  /**
   * Since when the phone sends for them, or null while it doesn't. A Child without control sends
   * for sharing alone, which their reminders come from too.
   */
  since(familyId: string, member: LocationMember, sharing: MemberSharing, now: Date): Date | null {
    if (isChildWithoutControl(member, sharing.settings)) return null;
    return this.trackSince(familyId, member, sharing, now);
  }
}
