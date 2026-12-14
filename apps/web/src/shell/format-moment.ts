import { useTranslation } from "react-i18next";

/** A moment as "19 December 2026 at 10:00", in the page's language. */
export function useFormatMoment(): (iso: string) => string {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, { dateStyle: "long", timeStyle: "short" });
  return (iso) => format.format(new Date(iso));
}
