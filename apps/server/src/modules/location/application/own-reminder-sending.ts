import {
  isChildWithoutControl,
  type LocationMember,
  type SharingSettings,
} from "../domain/who-sees-whom.ts";
import type {
  OwnReminderConsentRepository,
  ReminderRepository,
} from "../ports/reminder-repository.ts";

/**
 * Whether a member's phone sends their location for their own reminders (location 0011): while
 * "Use my location for my own reminders" is on and a reminder about themselves is set.
 */
export class OwnReminderSending {
  readonly #consents: OwnReminderConsentRepository;
  readonly #reminders: ReminderRepository;

  constructor(dependencies: {
    readonly consents: OwnReminderConsentRepository;
    readonly reminders: ReminderRepository;
  }) {
    this.#consents = dependencies.consents;
    this.#reminders = dependencies.reminders;
  }

  /**
   * Since when positions count for it, or null while the phone has nothing to send for it. A Child
   * without control always shares, so has no switch.
   */
  since(familyId: string, member: LocationMember, settings: SharingSettings): Date | null {
    if (isChildWithoutControl(member, settings)) return null;
    const onSince = this.#consents.onSince(familyId, member.memberId);
    if (onSince === null) return null;
    const isNeeded = this.#reminders
      .listSetAbout(familyId, member.memberId)
      .some((reminder) => reminder.ownerId === member.memberId);
    return isNeeded ? onSince : null;
  }
}
