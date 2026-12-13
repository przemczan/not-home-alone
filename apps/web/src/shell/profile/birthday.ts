import type { Birthday } from "@nothomealone/contracts";

/** A leap year, so 29 February has a date to be written from. */
const ANY_LEAP_YEAR = 2000;

/** The months' names in the language, January first, as a list of them names them. */
export function monthNames(language: string): readonly string[] {
  const format = new Intl.DateTimeFormat(language, { month: "long" });
  return Array.from({ length: 12 }, (_, index) => format.format(new Date(ANY_LEAP_YEAR, index, 1)));
}

/** The day and month as a date is written in the language, such as "12 March" or "12 marca". */
export function formatBirthday(
  birthday: Pick<Birthday, "day" | "month">,
  language: string,
): string {
  return new Intl.DateTimeFormat(language, { day: "numeric", month: "long" }).format(
    new Date(ANY_LEAP_YEAR, birthday.month - 1, birthday.day),
  );
}

/**
 * The age the member turns at their next birthday, counting today as the next one when it is
 * today; undefined without a year, or when they aren't born by then.
 */
export function turningAge(birthday: Birthday, today: Date): number | undefined {
  if (birthday.year === undefined) return undefined;
  const month = today.getMonth() + 1;
  const passed =
    month > birthday.month || (month === birthday.month && today.getDate() > birthday.day);
  const age = today.getFullYear() + (passed ? 1 : 0) - birthday.year;
  return age >= 1 ? age : undefined;
}
