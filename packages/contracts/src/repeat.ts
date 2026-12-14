import { z } from "zod";

/** docs/tasks/decisions/0010-recurring-as-built.md: the limits of a repeat rule and its end. */
export const REPEAT_INTERVAL_MAX = 99;
export const REPEAT_TIMES_MAX = 999;

export const repeatUnits = ["day", "week", "month", "year"] as const;
export type RepeatUnit = (typeof repeatUnits)[number];

/** ISO weekday numbers: 1 is Monday, 7 is Sunday; weeks start on Monday. */
export const weekdaySchema = z.int().min(1).max(7).describe("A weekday, 1 Monday to 7 Sunday.");

/**
 * The words a module's OpenAPI descriptions of a repeat use, so tasks speak of copies and due
 * dates and the calendar of occurrences and starts, while both share one shape.
 */
export interface RepeatTexts {
  readonly endsOn: string;
  readonly endsOnDate: string;
  readonly endsAfter: string;
  readonly endsAfterTimes: string;
  readonly endsNever: string;
  readonly weekdays: string;
  readonly dayOfMonth: string;
  readonly year: string;
  readonly repeat: string;
}

/** The shape of a repeat rule, described in a module's own words. */
export function defineRepeatSchema(texts: RepeatTexts) {
  const intervalSchema = z
    .int()
    .min(1)
    .max(REPEAT_INTERVAL_MAX)
    .describe("Every how many days, weeks, months or years, 1–99.");
  const endSchema = z
    .discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("never").describe(texts.endsNever) }),
      z.strictObject({
        kind: z.literal("on").describe(texts.endsOn),
        date: z.iso.date().describe(texts.endsOnDate),
      }),
      z.strictObject({
        kind: z.literal("after").describe(texts.endsAfter),
        times: z.int().min(1).max(REPEAT_TIMES_MAX).describe(texts.endsAfterTimes),
      }),
    ])
    .describe("How the series ends.");
  return z
    .discriminatedUnion("unit", [
      z.strictObject({
        unit: z.literal("day").describe("Repeats every `interval` days."),
        interval: intervalSchema,
        ends: endSchema,
      }),
      z.strictObject({
        unit: z.literal("week").describe("Repeats every `interval` weeks on `weekdays`."),
        interval: intervalSchema,
        weekdays: z
          .array(weekdaySchema)
          .min(1)
          .max(7)
          .refine((days) => new Set(days).size === days.length, {
            message: "A weekday is named twice.",
          })
          .describe(texts.weekdays),
        ends: endSchema,
      }),
      z.strictObject({
        unit: z.literal("month").describe("Repeats every `interval` months on `dayOfMonth`."),
        interval: intervalSchema,
        dayOfMonth: z.int().min(1).max(31).describe(texts.dayOfMonth),
        ends: endSchema,
      }),
      z.strictObject({
        unit: z.literal("year").describe(texts.year),
        interval: intervalSchema,
        ends: endSchema,
      }),
    ])
    .describe(texts.repeat);
}

/** A repeat in the calendar's words: every N days, weeks, months or years, with an end. */
export const repeatSchema = defineRepeatSchema({
  endsNever: "The series never ends.",
  endsOn: "No occurrence starts after `date`.",
  endsOnDate: "The last day an occurrence may start, `YYYY-MM-DD`; not before the first start.",
  endsAfter: "The series ends after `times` occurrences.",
  endsAfterTimes: "How many occurrences, the first included, 1–999.",
  weekdays: "The weekdays an occurrence falls on, at least one.",
  dayOfMonth: "The day of the month; past the month's end, its last day.",
  year: "Repeats every `interval` years on the first occurrence's day.",
  repeat:
    "How it repeats: every N days, weeks on chosen weekdays, months on a day of the month, or years on the first occurrence's day.",
});
export type Repeat = z.infer<typeof repeatSchema>;
export type RepeatEnd = Repeat["ends"];
