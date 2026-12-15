import { useTranslation } from "react-i18next";

/** A moment as "19 December 2026 at 10:00", in the page's language. */
export function useFormatMoment(): (iso: string) => string {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, { dateStyle: "long", timeStyle: "short" });
  return (iso) => format.format(new Date(iso));
}

/** The local day of a time, such as `2026-12-12`, to tell today and yesterday apart. */
export function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear())}-${month}-${day}`;
}

/** The day before `date`, at the same time. */
function dayBefore(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
}

/**
 * A day as a short heading, in the page's language: "Today", "Yesterday", then "Sat 12 Dec", with
 * the year when it isn't this one. `now` is when the page was read, so the headings stay put.
 */
export function useFormatDay(now: Date): (date: Date) => string {
  const { t, i18n } = useTranslation();
  const sameYear = new Intl.DateTimeFormat(i18n.language, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const otherYear = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });
  const today = localDay(now);
  const yesterday = localDay(dayBefore(now));
  return (date) => {
    const day = localDay(date);
    if (day === today) return t("moments.today");
    if (day === yesterday) return t("moments.yesterday");
    return (date.getFullYear() === now.getFullYear() ? sameYear : otherYear).format(date);
  };
}

/**
 * A recent moment, as a list shows it: "10:42" today, "Yesterday, 18:05", then the day alone,
 * "Sat 12 Dec", in the page's language.
 */
export function useFormatRecent(now: Date): (iso: string) => string {
  const { t, i18n } = useTranslation();
  const formatDay = useFormatDay(now);
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });
  const today = localDay(now);
  const yesterday = localDay(dayBefore(now));
  return (iso) => {
    const date = new Date(iso);
    const day = localDay(date);
    if (day === today) return time.format(date);
    if (day === yesterday) return t("moments.yesterdayAt", { time: time.format(date) });
    return formatDay(date);
  };
}
