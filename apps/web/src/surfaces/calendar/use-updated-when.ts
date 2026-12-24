import { useTranslation } from "react-i18next";
import { addDays, formatTime, wallClockIn } from "./time.ts";
import { useShownTimeZone } from "./shown-time-zone.tsx";
import { useNow } from "./use-now.ts";

/**
 * When an outside calendar was updated, as its texts take it: "today at 1:42 PM", "yesterday at
 * 6:20 PM", then "December 12 at 6:10 AM", with the year when it isn't this one; on the clock of
 * the zone shown.
 */
export function useUpdatedWhen(): (instant: string) => string {
  const { t, i18n } = useTranslation("calendar");
  const timeZone = useShownTimeZone().shown;
  const today = useNow(timeZone).slice(0, 10);
  return (instant) => {
    const { date } = wallClockIn(new Date(instant), timeZone);
    const time = formatTime(instant, timeZone, i18n.language);
    if (date === today) return t("outside.when.today", { time });
    if (date === addDays(today, -1)) return t("outside.when.yesterday", { time });
    const day = new Intl.DateTimeFormat(i18n.language, {
      timeZone,
      day: "numeric",
      month: "long",
      ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
    }).format(new Date(instant));
    return t("outside.when.day", { day, time });
  };
}
