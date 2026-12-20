import { EARLIEST_BIRTH_YEAR, problemTypes, type CalendarEvent } from "@nothomealone/contracts";
import { Icon } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { ApiProblem } from "../../api/client.ts";
import { BackLink as ShellBackLink } from "../../shell/back-link.tsx";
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
    case problemTypes.validationFailed:
      // A place picked that the member may no longer open, as it was deleted meanwhile.
      if (
        error instanceof ApiProblem &&
        (error.problem.reasons ?? []).includes("link-not-available")
      ) {
        return t("form.placeLinkNotAvailable");
      }
      return fallback;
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

/** Back to the calendar: the shell's 44px back button. */
export function BackLink() {
  const { t } = useTranslation("calendar");
  return <ShellBackLink to={calendarPath} label={t("event.backToCalendar")} />;
}
