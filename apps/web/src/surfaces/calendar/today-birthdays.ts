import type { UpcomingBirthday } from "@nothomealone/contracts";
import type { BirthdayRange } from "../../api/calendar.ts";
import { addDays } from "./time.ts";

/** How many days, today included, the calendar's card on Today looks ahead for birthdays. */
export const TODAY_BIRTHDAY_DAYS = 7;

/** How many of those birthdays the card names; "Show all" leads to the rest. */
export const TODAY_BIRTHDAY_COUNT = 3;

/** The week of birthdays the card asks for: `today` and the 6 days after it, both ends included. */
export function birthdayWeekFrom(today: string): BirthdayRange {
  return { from: today, to: addDays(today, TODAY_BIRTHDAY_DAYS - 1) };
}

/** The nearest of the birthdays, which the server gives by date then name, as many as the card names. */
export function nearestBirthdays(
  birthdays: readonly UpcomingBirthday[],
): readonly UpcomingBirthday[] {
  return birthdays.slice(0, TODAY_BIRTHDAY_COUNT);
}
