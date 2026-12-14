import type { EventFields } from "./event.ts";
import { isTimedChoice, type ReminderChoice, type ReminderSettings } from "./reminder-choices.ts";

/** Where a member's reminders of an occurrence come from. */
export type ReminderSource = "own" | "default" | "birthday" | "none";

/** The reminders a member gets for one occurrence. */
export interface EffectiveReminders {
  readonly source: ReminderSource;
  readonly choices: readonly ReminderChoice[];
}

/** What of an occurrence decides who it reminds. */
export type RemindingOccurrence = Pick<EventFields, "allDay" | "category" | "participantIds">;

/**
 * A member's reminders for an occurrence of an event they see (docs/calendar/decisions/0011-reminders-as-built.md):
 *
 * 1. Their own, kept for the whole series, when they set any: none when turned off. A choice of
 *    the other kind than the occurrence's (a changed occurrence made all-day, say) is left out,
 *    and when none is left, their default of the occurrence's kind applies.
 * 2. Otherwise, on a Birthday event, their birthday default.
 * 3. Otherwise, when they take part, their default for timed or all-day events.
 * 4. Otherwise none.
 *
 * `own` is undefined when the member has no row of their own on the event.
 */
export function effectiveReminders(
  occurrence: RemindingOccurrence,
  memberId: string,
  own: readonly ReminderChoice[] | undefined,
  settings: ReminderSettings,
): EffectiveReminders {
  if (own !== undefined) {
    if (own.length === 0) return { source: "own", choices: [] };
    const fitting = own.filter((choice) => fits(occurrence, choice));
    if (fitting.length > 0) return { source: "own", choices: fitting };
    return defaultFor(occurrence, settings);
  }
  if (occurrence.category === "birthday" || occurrence.participantIds.includes(memberId)) {
    return defaultFor(occurrence, settings);
  }
  return { source: "none", choices: [] };
}

/** Whether the choice is of the occurrence's kind: minutes for a timed one, days for an all-day one. */
export function fits(occurrence: Pick<EventFields, "allDay">, choice: ReminderChoice): boolean {
  return isTimedChoice(choice) !== occurrence.allDay;
}

/** The member's default for the occurrence: their birthday one on a Birthday event, else of its kind. */
function defaultFor(
  occurrence: RemindingOccurrence,
  settings: ReminderSettings,
): EffectiveReminders {
  const birthday = occurrence.category === "birthday";
  const choice = birthday
    ? settings.birthdays
    : occurrence.allDay
      ? settings.allDay
      : settings.timed;
  if (choice === null) return { source: "none", choices: [] };
  return { source: birthday ? "birthday" : "default", choices: [choice] };
}
