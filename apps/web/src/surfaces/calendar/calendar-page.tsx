import { OCCURRENCE_RANGE_MAX_DAYS, type CalendarOccurrence } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Icon,
  PageHeader,
  Switch,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useOccurrences } from "../../api/calendar.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { PrivateMark } from "./event-parts.tsx";
import { mayEdit } from "./event-rules.ts";
import { eventPath, newEventPath } from "./paths.ts";
import { TimeZoneNote, useShownTimeZone } from "./shown-time-zone.tsx";
import { addDays, dayIn, formatDayHeading, formatTime } from "./time.ts";
import { useEventViewer } from "./use-event-viewer.ts";

/** How many days the list shows at first, and how many more each "Show more" adds. */
const DAYS_A_PAGE = 30;

/** The day an occurrence shows under: the day it starts in the zone shown, or the list's first. */
function dayOf(occurrence: CalendarOccurrence, shownZone: string, first: string): string {
  const day =
    occurrence.allDay || occurrence.startsAt === null
      ? occurrence.start.slice(0, 10)
      : dayIn(new Date(occurrence.startsAt), shownZone);
  return day < first ? first : day;
}

/** The occurrences by day, in the server's order within each. */
function byDay(
  occurrences: readonly CalendarOccurrence[],
  shownZone: string,
  first: string,
): readonly (readonly [string, readonly CalendarOccurrence[]])[] {
  const days = new Map<string, CalendarOccurrence[]>();
  for (const occurrence of occurrences) {
    const day = dayOf(occurrence, shownZone, first);
    days.set(day, [...(days.get(day) ?? []), occurrence]);
  }
  return [...days.entries()].toSorted(([a], [b]) => a.localeCompare(b));
}

/**
 * The events of the next 30 days, by day, in the zone shown, with more a month at a time, and a
 * filter for the events the member takes part in.
 */
export function CalendarPage() {
  const { t } = useTranslation("calendar");
  const viewer = useEventViewer();
  const zone = useShownTimeZone();
  const [days, setDays] = useState(DAYS_A_PAGE);
  const [takingPart, setTakingPart] = useState(false);
  // The list starts on the day the screen opened, so it doesn't move under the member at midnight.
  const [openedAt] = useState(() => new Date());
  const from = dayIn(openedAt, zone.shown);
  const to = addDays(from, days - 1);
  const occurrences = useOccurrences({ from, to, timeZone: zone.shown, takingPart });

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title={t("list.title")}
        actions={
          viewer !== undefined && mayEdit(viewer) ? (
            <RouterButtonLink to={newEventPath} iconLeft={<Icon name="plus" size={14} />}>
              {t("list.newEvent")}
            </RouterButtonLink>
          ) : null
        }
      />
      <div className="flex flex-col gap-3">
        <Switch
          label={t("list.takingPart")}
          checked={takingPart}
          onChange={(checked) => {
            setTakingPart(checked);
          }}
        />
        <TimeZoneNote />
      </div>
      {occurrences.isError && !occurrences.isSuccess ? (
        <Alert tone="danger">{t("list.loadFailed")}</Alert>
      ) : null}
      {occurrences.isSuccess ? (
        <>
          <Days
            days={byDay(occurrences.data.occurrences, zone.shown, from)}
            shownZone={zone.shown}
          />
          {occurrences.isError ? <Alert tone="danger">{t("list.loadFailed")}</Alert> : null}
          {days < OCCURRENCE_RANGE_MAX_DAYS ? (
            <div>
              <Button
                variant="secondary"
                loading={occurrences.isPlaceholderData}
                onClick={() => {
                  // One list covers at most as many days as the server answers.
                  setDays((shown) => Math.min(shown + DAYS_A_PAGE, OCCURRENCE_RANGE_MAX_DAYS));
                }}
              >
                {t("list.showMore")}
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function Days({
  days,
  shownZone,
}: {
  readonly days: readonly (readonly [string, readonly CalendarOccurrence[]])[];
  readonly shownZone: string;
}) {
  const { t, i18n } = useTranslation("calendar");
  if (days.length === 0) {
    return (
      <Card padding="none">
        <EmptyState icon="calendar" title={t("list.empty")} compact />
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {days.map(([day, occurrences]) => {
        const heading = formatDayHeading(day, i18n.language);
        return (
          <section key={day} className="flex flex-col gap-2">
            <h2 className="m-0 type-section-title text-fg-1">{heading}</h2>
            <Card padding="none">
              <ul aria-label={heading} className="m-0 flex list-none flex-col p-0">
                {occurrences.map((occurrence) => (
                  <li
                    key={`${occurrence.eventId}/${occurrence.occurrence ?? ""}`}
                    className="border-t border-solid border-border first:border-t-0"
                  >
                    <OccurrenceRow occurrence={occurrence} shownZone={shownZone} />
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        );
      })}
    </div>
  );
}

/** The whole row is the link: its name starts with the event's title. */
function OccurrenceRow({
  occurrence,
  shownZone,
}: {
  readonly occurrence: CalendarOccurrence;
  readonly shownZone: string;
}) {
  const { t, i18n } = useTranslation("calendar");
  const time =
    occurrence.allDay || occurrence.startsAt === null || occurrence.endsAt === null
      ? t("list.allDay")
      : `${formatTime(occurrence.startsAt, shownZone, i18n.language)} – ${formatTime(occurrence.endsAt, shownZone, i18n.language)}`;

  return (
    <Link
      // The href, which carries the occurrence, wins over `to`, which the types ask for.
      to={eventPath(occurrence.eventId)}
      href={eventPath(occurrence.eventId, occurrence.occurrence)}
      className="flex min-h-row items-center gap-3 px-4 py-3 text-fg-1 no-underline hover:bg-control-hover focus-visible:shadow-focus"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="type-body font-semibold wrap-anywhere">{occurrence.title}</span>{" "}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 type-body-sm text-fg-3">
          <span className="inline-flex items-center gap-1">
            <Icon name="clock" size={14} />
            {time}
          </span>{" "}
          <span>{t(`categories.${occurrence.category}`)}</span>
          {occurrence.place === "" ? null : (
            <>
              {" "}
              <span className="wrap-anywhere">{occurrence.place}</span>
            </>
          )}
          {occurrence.repeats ? (
            <>
              {" "}
              <span className="inline-flex items-center gap-1">
                <Icon name="repeat" size={14} />
                {t("list.repeats")}
              </span>
            </>
          ) : null}
          {occurrence.private ? (
            <>
              {" "}
              <PrivateMark />
            </>
          ) : null}
        </span>
      </span>
      <Icon name="chevron-right" size={16} className="flex-none text-fg-3" />
    </Link>
  );
}
