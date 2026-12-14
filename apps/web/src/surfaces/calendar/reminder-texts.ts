import {
  dayReminderDaysChoices,
  timedReminderMinutesChoices,
  type DayReminderDays,
  type EventReminderChoice,
  type TimedReminderMinutes,
} from "@nothomealone/contracts";
import type { TFunction } from "i18next";

/**
 * How long before a timed event a reminder fires, in words: at start, or so many minutes, hours,
 * days or weeks before. `inline` is the lower-case form a sentence goes on with.
 */
export function minutesLabel(
  minutes: TimedReminderMinutes,
  t: TFunction<"calendar">,
  inline = false,
): string {
  if (minutes === 0) return t(inline ? "reminders.atStartInline" : "reminders.atStart");
  if (minutes % 10080 === 0) return t("reminders.weeks", { count: minutes / 10080 });
  if (minutes % 1440 === 0) return t("reminders.days", { count: minutes / 1440 });
  if (minutes % 60 === 0) return t("reminders.hours", { count: minutes / 60 });
  return t("reminders.minutes", { count: minutes });
}

/** The day before an all-day event or a birthday a reminder fires, in words: on the day, or before. */
export function daysLabel(days: DayReminderDays, t: TFunction<"calendar">, inline = false): string {
  if (days === 0) return t(inline ? "reminders.onTheDayInline" : "reminders.onTheDay");
  if (days % 7 === 0) return t("reminders.weeks", { count: days / 7 });
  return t("reminders.days", { count: days });
}

/** One reminder as a sentence goes on with it: "1 hour before", "on the day at 08:00". */
export function choiceText(choice: EventReminderChoice, t: TFunction<"calendar">): string {
  return "minutesBefore" in choice
    ? minutesLabel(choice.minutesBefore, t, true)
    : t("reminders.dayAt", { day: daysLabel(choice.daysBefore, t, true), time: choice.time });
}

/** Reminders as a sentence goes on with them, by commas. */
export function choicesText(
  choices: readonly EventReminderChoice[],
  t: TFunction<"calendar">,
): string {
  return choices.length === 0
    ? t("reminders.noneInline")
    : choices.map((choice) => choiceText(choice, t)).join(", ");
}

export function isMinutesChoice(value: number): value is TimedReminderMinutes {
  return timedReminderMinutesChoices.some((choice) => choice === value);
}

export function isDaysChoice(value: number): value is DayReminderDays {
  return dayReminderDaysChoices.some((choice) => choice === value);
}
