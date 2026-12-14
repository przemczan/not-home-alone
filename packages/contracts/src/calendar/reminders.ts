import { z } from "zod";

// docs/calendar/decisions/0005-reminders.md and the as-built record of calendar reminders: each
// member's defaults, and their own reminders on an event.

/** The minutes before a timed event's start a reminder may fire: at start up to 1 week before. */
export const timedReminderMinutesChoices = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080] as const;
export type TimedReminderMinutes = (typeof timedReminderMinutesChoices)[number];

/** The days before an all-day event or a birthday a reminder may fire: on the day up to 1 week before. */
export const dayReminderDaysChoices = [0, 1, 2, 7] as const;
export type DayReminderDays = (typeof dayReminderDaysChoices)[number];

/** The most reminders a member may set on one event. */
export const OWN_REMINDERS_MAX = 3;

const reminderTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .describe("`HH:MM` on the member's own wall clock, wherever they are.");

export const timedReminderChoiceSchema = z
  .strictObject({
    minutesBefore: z
      .literal(timedReminderMinutesChoices)
      .describe(
        "How many minutes before the event's start: 0, 5, 10, 15, 30, 60, 120, 1440, 2880 or 10080.",
      ),
  })
  .describe("A reminder of a timed event, real minutes before its start.");
export type TimedReminderChoice = z.infer<typeof timedReminderChoiceSchema>;

export const dayReminderChoiceSchema = z
  .strictObject({
    daysBefore: z
      .literal(dayReminderDaysChoices)
      .describe("How many days before the day: 0 (on the day), 1, 2 or 7."),
    time: reminderTimeSchema,
  })
  .describe("A reminder of an all-day event or a birthday, at a time on a day before it.");
export type DayReminderChoice = z.infer<typeof dayReminderChoiceSchema>;

export const eventReminderChoiceSchema = z
  .union([timedReminderChoiceSchema, dayReminderChoiceSchema])
  .describe("One reminder: minutes before a timed event, or a day and time for an all-day one.");
export type EventReminderChoice = z.infer<typeof eventReminderChoiceSchema>;

export const calendarReminderSettingsSchema = z
  .strictObject({
    timed: timedReminderChoiceSchema
      .nullable()
      .describe("The default for timed events the member takes part in; null for none."),
    allDay: dayReminderChoiceSchema
      .nullable()
      .describe("The default for all-day events the member takes part in; null for none."),
    birthdays: dayReminderChoiceSchema
      .nullable()
      .describe("The default for every birthday the member sees; null for none."),
  })
  .describe("The caller's default calendar reminders.");
export type CalendarReminderSettings = z.infer<typeof calendarReminderSettingsSchema>;

/** The defaults of a member who never changed them: 1 hour before, the day before at 18:00, on the day at 08:00. */
export const defaultCalendarReminderSettings: CalendarReminderSettings = {
  timed: { minutesBefore: 60 },
  allDay: { daysBefore: 1, time: "18:00" },
  birthdays: { daysBefore: 0, time: "08:00" },
};

function choiceKey(choice: EventReminderChoice): string {
  return "minutesBefore" in choice
    ? `m${choice.minutesBefore}`
    : `d${choice.daysBefore}@${choice.time}`;
}

export const setOwnRemindersSchema = z
  .strictObject({
    choices: z
      .array(eventReminderChoiceSchema)
      .max(OWN_REMINDERS_MAX)
      .refine((choices) => new Set(choices.map(choiceKey)).size === choices.length, {
        message: "The same reminder is chosen twice.",
      })
      .describe("Up to 3 reminders, each different; none turns the event's reminders off."),
  })
  .describe("The caller's own reminders on an event, for every repeat of it.");
export type SetOwnReminders = z.infer<typeof setOwnRemindersSchema>;

export const effectiveReminderSources = ["own", "default", "birthday", "none"] as const;
export type EffectiveReminderSource = (typeof effectiveReminderSources)[number];

export const ownRemindersSchema = z
  .strictObject({
    own: z
      .array(eventReminderChoiceSchema)
      .nullable()
      .describe("The caller's own reminders on the event; empty when off, null for their default."),
    kind: z
      .enum(["timed", "allDay"])
      .describe("Whether the occurrence shown is timed or all day, which reminders it offers."),
    effective: z
      .strictObject({
        source: z
          .enum(effectiveReminderSources)
          .describe(
            "Where they come from: the caller's own, their default for events they take part in, their birthday default, or none.",
          ),
        choices: z
          .array(eventReminderChoiceSchema)
          .describe("The reminders the occurrence shown gives the caller."),
      })
      .describe("The reminders the caller gets for the occurrence shown."),
  })
  .describe("The caller's reminders on an event, at one occurrence.");
export type OwnReminders = z.infer<typeof ownRemindersSchema>;
