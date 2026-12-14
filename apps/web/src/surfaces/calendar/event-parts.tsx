import { EARLIEST_BIRTH_YEAR, problemTypes, type CalendarEvent } from "@nothomealone/contracts";
import { Icon } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { calendarPath } from "./paths.ts";
import { formatDates, formatMoments } from "./time.ts";

type EventTimes = Pick<CalendarEvent, "allDay" | "start" | "end" | "startsAt" | "endsAt">;

/**
 * When an event or an occurrence is: its dates for an all-day one, the same everywhere; else its
 * moments on the wall clock of the zone shown.
 */
export function whenText(event: EventTimes, shownZone: string, language: string): string {
  if (event.allDay || event.startsAt === null || event.endsAt === null) {
    return formatDates(event.start.slice(0, 10), event.end.slice(0, 10), language);
  }
  return formatMoments(event.startsAt, event.endsAt, shownZone, language);
}

/**
 * The words for an error the server answered of an event: a reason of the calendar's own, one the
 * common words name, or "didn't work".
 */
export function eventErrorText(error: unknown, t: TFunction<"calendar">, fallback: string): string {
  switch (problemTypeOf(error)) {
    case problemTypes.eventEndsBeforeStart:
      return t("form.endsBeforeStart");
    case problemTypes.repeatNotOnStart:
      return t("form.repeatNotOnStart");
    case problemTypes.birthYearNotAllowed:
      return t("form.birthYearNotAllowed", { min: EARLIEST_BIRTH_YEAR });
    case problemTypes.participantNotAllowed:
      return t("form.participantNotAllowed");
    case problemTypes.eventAlreadyShared:
      return t("event.alreadyShared");
    case problemTypes.forbidden:
      return t("event.forbidden");
    case problemTypes.notFound:
      return t("event.notFound");
    default: {
      const key = commonErrorKey(error);
      return key === "errors.generic" ? fallback : t(key, { ns: "common" });
    }
  }
}

/** The lock and "Private", which only the event's owner ever sees. */
export function PrivateMark() {
  const { t } = useTranslation("calendar");
  return (
    <span className="inline-flex items-center gap-1 type-body-sm text-muted-foreground">
      <Icon name="lock" size={14} />
      {t("event.private")}
    </span>
  );
}

/** Back to the calendar: a 44px-high link with an arrow. */
export function BackLink() {
  const { t } = useTranslation("calendar");
  return (
    <Link
      to={calendarPath}
      className="inline-flex min-h-control-md items-center gap-1.5 type-label text-muted-foreground no-underline hover:text-foreground focus-visible:shadow-focus"
    >
      <Icon name="arrow-left" size={16} />
      {t("event.backToCalendar")}
    </Link>
  );
}
