import {
  cn,
  EmptyState,
  Icon,
  memberColourTones,
  type CalendarViewEvent,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PrivateMark } from "./event-parts.tsx";
import {
  isOutsideEvent,
  type CalendarScreenEvent,
  type OutsideScreenEvent,
} from "./occurrence-view.ts";
import { OutsideCalendarSquare } from "./outside-calendar-parts.tsx";
import { newEventPath } from "./paths.ts";
import { addDays, formatDayHeading, formatWallTimes } from "./time.ts";

/**
 * Whether an event as the views draw it falls on `day`. Its wall-clock times compare as text: a
 * date sorts before every time of that day, and the end is exclusive. One without length is on the
 * day it starts.
 */
export function fallsOn(event: CalendarViewEvent, day: string): boolean {
  const dayStart = event.allDay ? day : `${day}T00:00`;
  return event.start < addDays(day, 1) && (event.end > dayStart || event.start >= dayStart);
}

const rowClasses =
  "flex min-h-row items-center gap-3 rounded-sm px-2 py-2 text-foreground no-underline hover:bg-accent focus-ring-inset";

/**
 * Events as a list, each opening its occurrence: its members' colour dot, its title, its times or
 * "All day", and the private mark on a private one. An outside calendar's event has a hollow square
 * and its calendar's name, and opens in place. The phone month's chosen day and the calendar's card
 * on Today show the same rows, so an event reads alike in both.
 */
export function DayEventRows({
  events,
  label,
  onOutsideOpen,
}: {
  /** The events in the order shown, as the views draw them. */
  readonly events: readonly CalendarScreenEvent[];
  /** The list's name for screen readers, such as the day it is of. */
  readonly label: string;
  readonly onOutsideOpen: (event: OutsideScreenEvent) => void;
}) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-1 p-0">
      {events.map((event) => (
        <li key={event.id}>
          {isOutsideEvent(event) ? (
            <button
              type="button"
              className={cn(rowClasses, "w-full cursor-pointer border-0 bg-transparent text-left")}
              onClick={() => {
                onOutsideOpen(event);
              }}
            >
              <OutsideCalendarSquare colour={event.colour} />
              <RowText event={event}>
                <span className="inline-flex min-w-0 items-center gap-1">
                  <Icon name="rss" size={14} className="flex-none" />
                  <span className="wrap-anywhere">{event.outsideCalendar}</span>
                </span>
              </RowText>
            </button>
          ) : (
            <Link
              // The id is the occurrence's address; the href, which keeps its `?at=`, wins over `to`.
              to={event.id}
              href={event.id}
              className={rowClasses}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-2.5 flex-none rounded-full",
                  event.colour === null ? "bg-subtle-foreground" : "bg-(--nha-member-strong)",
                )}
                style={{
                  "--nha-member-strong":
                    event.colour === null ? undefined : memberColourTones(event.colour).strong,
                }}
              />
              <RowText event={event}>{event.private ? <PrivateMark /> : null}</RowText>
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

/** A row's title over its times and what marks it, then the chevron. */
function RowText({
  event,
  children,
}: {
  readonly event: CalendarViewEvent;
  readonly children: ReactNode;
}) {
  const { t, i18n } = useTranslation("calendar");
  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="type-body font-semibold wrap-anywhere">{event.title}</span>{" "}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 type-body-sm text-subtle-foreground">
          <span className="inline-flex items-center gap-1">
            <Icon name="clock" size={14} />
            {event.allDay ? t("allDay") : formatWallTimes(event.start, event.end, i18n.language)}
          </span>
          {children === null ? null : <> {children}</>}
        </span>
      </span>
      <Icon name="chevron-right" size={16} className="flex-none text-subtle-foreground" />
    </>
  );
}

/**
 * The phone month's chosen day, under the grid in the calendar's card: its events, each opening
 * its occurrence, then "New event on this day" for a member who may make events, as a tap on a
 * day of the phone's month only picks it.
 */
export function DayList({
  day,
  events,
  newEventHref,
  onOutsideOpen,
}: {
  readonly day: string;
  readonly events: readonly CalendarScreenEvent[];
  readonly onOutsideOpen: (event: OutsideScreenEvent) => void;
  /** Where a new event on the day is made; none for a member who may not make events. */
  readonly newEventHref?: string | undefined;
}) {
  const { t, i18n } = useTranslation("calendar");
  const headingId = useId();
  const heading = formatDayHeading(day, i18n.language);
  const onDay = events.filter((event) => fallsOn(event, day));
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-1 border-t border-solid border-border px-2 pt-3 pb-2"
    >
      <h2 id={headingId} className="m-0 px-2 pb-1 type-card-title text-foreground">
        {heading}
      </h2>
      {onDay.length === 0 ? (
        <EmptyState icon="calendar" title={t("noEvents")} compact />
      ) : (
        <DayEventRows events={onDay} label={heading} onOutsideOpen={onOutsideOpen} />
      )}
      {newEventHref === undefined ? null : (
        <Link
          // The href, which keeps the `?date=`, wins over `to`.
          to={newEventPath}
          href={newEventHref}
          className={cn(rowClasses, "min-h-control-md type-label text-muted-foreground")}
        >
          <Icon name="plus" size={16} className="flex-none" />
          {t("dayList.newEvent")}
        </Link>
      )}
    </section>
  );
}
