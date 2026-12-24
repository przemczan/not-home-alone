import { useTranslation } from "react-i18next";
import { refusalText } from "./outside-calendar-errors.ts";
import { useShownTimeZone } from "./shown-time-zone.tsx";

/** Words the server's refusals in the page's language, their times in the zone shown. */
export function useRefusalText(): (error: unknown) => string {
  const { t, i18n } = useTranslation("calendar");
  const timeZone = useShownTimeZone().shown;
  return (error) => refusalText(error, { t, language: i18n.language, timeZone });
}
