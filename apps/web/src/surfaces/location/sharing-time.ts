import { useTranslation } from "react-i18next";
import { localDay } from "../../shell/format-moment.ts";

export const HOUR_MS = 60 * 60 * 1000;

/** A time of day as a time input gives it: `HH:MM`, 24-hour. */
export const TIME_OF_DAY_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * The next moment at a time of day on the viewer's clock: today, or tomorrow once it has passed,
 * so "Until 08:00" picked in the evening means the next morning.
 */
export function nextTimeOfDay(time: string, now: Date): Date {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const moment = new Date(now);
  moment.setHours(hours, minutes, 0, 0);
  if (moment.getTime() <= now.getTime()) moment.setDate(moment.getDate() + 1);
  return moment;
}

/** The time a "Until a time" starts at: the first whole hour at least an hour from now. */
export function defaultTimeOfDay(now: Date): string {
  const moment = new Date(now.getTime() + HOUR_MS);
  if (moment.getMinutes() > 0 || moment.getSeconds() > 0 || moment.getMilliseconds() > 0) {
    moment.setHours(moment.getHours() + 1, 0, 0, 0);
  }
  return `${String(moment.getHours()).padStart(2, "0")}:00`;
}

/** A moment as an end is said: "18:00" today, with its day after today. */
export function useFormatUntil(now: Date): (moment: Date | string) => string {
  const { i18n } = useTranslation();
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });
  const dayAndTime = new Intl.DateTimeFormat(i18n.language, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  const today = localDay(now);
  return (moment) => {
    const date = typeof moment === "string" ? new Date(moment) : moment;
    return localDay(date) === today ? time.format(date) : dayAndTime.format(date);
  };
}

/** Names joined as the language says a list: "Tomek and Ewa", "Anna, Tomek and Ewa". */
export function useNameList(): (names: readonly string[]) => string {
  const { i18n } = useTranslation();
  const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
  return (names) => list.format(names);
}
