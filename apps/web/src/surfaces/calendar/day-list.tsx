import { Card, cn, EmptyState, Icon, type CalendarViewEvent } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { memberColourSwatches } from "../../shell/profile/colour-field.tsx";
import { PrivateMark } from "./event-parts.tsx";
import { addDays, formatDayHeading } from "./time.ts";

/**
 * Whether an event as the views draw it falls on `day`. Its wall-clock times compare as text: a
 * date sorts before every time of that day, and the end is exclusive.
 */
export function fallsOn(event: CalendarViewEvent, day: string): boolean {
  const dayStart = event.allDay ? day : `${day}T00:00`;
  return event.start < addDays(day, 1) && event.end > dayStart;
}

/** A wall-clock `YYYY-MM-DDTHH:mm` as the language writes its time: "10:00 AM". */
function formatWallTime(wallClock: string, language: string): string {
  return new Intl.DateTimeFormat(language, { timeStyle: "short", timeZone: "UTC" }).format(
    new Date(`${wallClock}:00Z`),
  );
}

/** The phone month's chosen day: its events listed under the grid, each opening its occurrence. */
export function DayList({
  day,
  events,
}: {
  readonly day: string;
  readonly events: readonly CalendarViewEvent[];
}) {
  const { t, i18n } = useTranslation("calendar");
  const heading = formatDayHeading(day, i18n.language);
  const onDay = events.filter((event) => fallsOn(event, day));
  return (
    <section className="flex flex-col gap-2">
      <h2 className="m-0 type-section-title text-foreground">{heading}</h2>
      <Card padding="none">
        {onDay.length === 0 ? (
          <EmptyState icon="calendar" title={t("noEvents")} compact />
        ) : (
          <ul aria-label={heading} className="m-0 flex list-none flex-col p-0">
            {onDay.map((event) => (
              <li key={event.id} className="border-t border-solid border-border first:border-t-0">
                <Link
                  // The id is the occurrence's address; the href, which keeps its `?at=`, wins over `to`.
                  to={event.id}
                  href={event.id}
                  className="flex min-h-row items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-accent focus-visible:shadow-focus"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-2.5 flex-none rounded-full",
                      event.colour === null
                        ? "bg-subtle-foreground"
                        : memberColourSwatches[event.colour],
                    )}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="type-body font-semibold wrap-anywhere">{event.title}</span>{" "}
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 type-body-sm text-subtle-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Icon name="clock" size={14} />
                        {event.allDay
                          ? t("allDay")
                          : `${formatWallTime(event.start, i18n.language)} – ${formatWallTime(event.end, i18n.language)}`}
                      </span>
                      {event.private ? (
                        <>
                          {" "}
                          <PrivateMark />
                        </>
                      ) : null}
                    </span>
                  </span>
                  <Icon
                    name="chevron-right"
                    size={16}
                    className="flex-none text-subtle-foreground"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
