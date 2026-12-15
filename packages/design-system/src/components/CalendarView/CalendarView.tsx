import FullCalendar, {
  type CalendarOptions,
  type CalendarRef,
  type DateClickInfo,
  type DatesSetInfo,
  type DayCellInfo,
  type DayHeaderInfo,
  type EventClickInfo,
  type EventDisplayInfo,
  type EventInput,
} from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import listPlugin from "@fullcalendar/react/list";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { cn } from "../../lib/cn.ts";
import type { MemberColour } from "../Avatar/Avatar.tsx";
import { Icon } from "../Icon/Icon.tsx";
import type {
  CalendarViewEvent,
  CalendarViewKind,
  CalendarViewLabels,
  CalendarViewRange,
} from "./types.ts";

/** FullCalendar's view for each of ours; the list covers the same month as the month grid. */
const fullCalendarViews = {
  month: "dayGridMonth",
  week: "timeGridWeek",
  day: "timeGridDay",
  list: "listMonth",
} as const satisfies Record<CalendarViewKind, string>;

/** The standard packages only (docs/design-system/decisions/0011-fullcalendar-views.md). */
const plugins = [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin];

/**
 * Each member colour's event (tint, text tone and the bar in the strong tone) and dot, spelled out
 * so Tailwind finds every class (docs/design-system/decisions/0007-member-colours.md).
 */
const memberColourClasses = {
  red: {
    event: "bg-member-red-subtle text-member-red-foreground border-member-red",
    dot: "bg-member-red",
  },
  orange: {
    event: "bg-member-orange-subtle text-member-orange-foreground border-member-orange",
    dot: "bg-member-orange",
  },
  yellow: {
    event: "bg-member-yellow-subtle text-member-yellow-foreground border-member-yellow",
    dot: "bg-member-yellow",
  },
  green: {
    event: "bg-member-green-subtle text-member-green-foreground border-member-green",
    dot: "bg-member-green",
  },
  teal: {
    event: "bg-member-teal-subtle text-member-teal-foreground border-member-teal",
    dot: "bg-member-teal",
  },
  blue: {
    event: "bg-member-blue-subtle text-member-blue-foreground border-member-blue",
    dot: "bg-member-blue",
  },
  violet: {
    event: "bg-member-violet-subtle text-member-violet-foreground border-member-violet",
    dot: "bg-member-violet",
  },
  pink: {
    event: "bg-member-pink-subtle text-member-pink-foreground border-member-pink",
    dot: "bg-member-pink",
  },
} as const satisfies Record<MemberColour, { event: string; dot: string }>;

/** An event without a member colour. */
const neutralEventClasses = "bg-neutral-subtle text-neutral-foreground border-border-strong";

/** A compact month day shows at most this many dots, one per member colour. */
const MAX_DOTS = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The close button's icon on a day's popover; its name is the `close` label. */
function popoverCloseContent() {
  return <Icon name="x" size={16} />;
}

/** The calendar runs in UTC on wall-clock times, so a FullCalendar date's UTC fields are the wall clock. */
function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** A picked slot's start as `onSlotPick` gives it: `YYYY-MM-DD` for a day, `YYYY-MM-DDTHH:mm` for a time. */
export function slotOf(date: Date, allDay: boolean): string {
  return date.toISOString().slice(0, allDay ? 10 : 16);
}

/** A wall-clock `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`, as milliseconds of the UTC calendar. */
function wallClockMs(value: string): number {
  return Date.parse(value.length === 10 ? `${value}T00:00Z` : `${value}Z`);
}

/** The days an event covers, `YYYY-MM-DD`: an all-day event's end is exclusive, a timed one's end instant too. */
function daysOf(event: CalendarViewEvent): string[] {
  const start = wallClockMs(event.start);
  const end = Math.max(wallClockMs(event.end), start + 1);
  const days: string[] = [];
  for (let day = start - (start % DAY_MS); day < end; day += DAY_MS) {
    days.push(dayOf(new Date(day)));
  }
  return days;
}

/** Each day's dots, in the order the events are given: their members' colours, once each, at most MAX_DOTS. */
function dotsByDay(events: readonly CalendarViewEvent[]): Map<string, MemberColour[]> {
  const byDay = new Map<string, MemberColour[]>();
  for (const event of events) {
    for (const day of daysOf(event)) {
      const dots = byDay.get(day) ?? [];
      for (const colour of event.dots) {
        if (dots.length < MAX_DOTS && !dots.includes(colour)) dots.push(colour);
      }
      byDay.set(day, dots);
    }
  }
  return byDay;
}

export interface CalendarViewProps {
  /** The view: a month grid, a week's or a day's time grid, or the month as a list. */
  readonly view: CalendarViewKind;
  /** `YYYY-MM-DD`: the day the view shows or is around. Changing it moves the view. */
  readonly date: string;
  /** The wall clock in the shown zone, `YYYY-MM-DDTHH:mm`: today's mark and the now line. */
  readonly now: string;
  /** The screen's language, such as `"en"` or `"pl"`: dates and times are formatted with `Intl`. */
  readonly locale: string;
  /** The words the calendar shows. */
  readonly labels: CalendarViewLabels;
  /**
   * The phone month: each day shows a dot per member colour of its events instead of event bars,
   * and tapping a day calls `onDayPick`, for the screen to list that day's events below.
   */
  readonly compact?: boolean;
  /** In the compact month, the day whose events the screen lists, `YYYY-MM-DD`; it is marked. */
  readonly pickedDate?: string;
  readonly events: readonly CalendarViewEvent[];
  /** The days the view shows, both included; called when the view first shows and on every move. */
  readonly onRangeChange: (range: CalendarViewRange) => void;
  /** An event was tapped, clicked or opened with Enter or Space. */
  readonly onEventOpen: (id: string) => void;
  /** In the compact month, a day was tapped. */
  readonly onDayPick?: (date: string) => void;
  /**
   * A day or time was picked to start a new event: a month day as (`YYYY-MM-DD`, true), a time
   * slot of the week or day grid as (`YYYY-MM-DDTHH:mm`, false), its all-day row as
   * (`YYYY-MM-DD`, true). Without it nothing but events can be picked. Not in the compact month.
   */
  readonly onSlotPick?: (start: string, allDay: boolean) => void;
}

/**
 * The calendar's day, week, month and list views: FullCalendar 7, styled with the design system's
 * tokens. Events carry their member's colour (tint, text tone and a bar), the time and a lock when
 * private; today is marked in the accent. Weeks start on Monday, and times are wall-clock times of
 * the zone the screen shows. The screen draws the toolbar and keeps `view` and `date`.
 *
 * @example
 * <CalendarView
 *   view="month"
 *   date="2026-12-14"
 *   now="2026-12-14T09:30"
 *   locale="en"
 *   labels={labels}
 *   events={events}
 *   onRangeChange={setRange}
 *   onEventOpen={openEvent}
 * />
 */
export function CalendarView({
  view,
  date,
  now,
  locale,
  labels,
  compact = false,
  pickedDate,
  events,
  onRangeChange,
  onEventOpen,
  onDayPick,
  onSlotPick,
}: CalendarViewProps) {
  const calendarRef = useRef<CalendarRef>(null);

  // FullCalendar keeps its own view and date after it mounts: move it when the props change.
  const shown = useRef({ view, date });
  useEffect(() => {
    if (shown.current.view === view && shown.current.date === date) return;
    shown.current = { view, date };
    calendarRef.current?.getApi().changeView(fullCalendarViews[view], date);
  }, [view, date]);

  // The latest callbacks, so the options don't change, and FullCalendar re-render, with each one.
  const more = labels.more;
  const callbacks = useRef({ onRangeChange, onEventOpen, onDayPick, onSlotPick, more });
  useLayoutEffect(() => {
    callbacks.current = { onRangeChange, onEventOpen, onDayPick, onSlotPick, more };
  });
  const { allDay: allDayLabel, noEvents, close, timed, week, events: eventsLabel } = labels;
  const privateLabel = labels.private;
  const slotsPickable = onSlotPick !== undefined;
  // The time grids scroll inside a fixed height, from scrollTime; the month and the list grow.
  const timeGrid = view === "week" || view === "day";

  const eventsById = useMemo(() => new Map(events.map((event) => [event.id, event])), [events]);
  const eventInputs = useMemo(
    (): EventInput[] =>
      compact
        ? []
        : events.map(({ id, title, start, end, allDay }) => ({ id, title, start, end, allDay })),
    [events, compact],
  );
  const dots = useMemo(() => (compact ? dotsByDay(events) : new Map()), [events, compact]);

  const options = useMemo((): CalendarOptions => {
    const toneOf = (info: EventDisplayInfo): string => {
      const colour = eventsById.get(info.event.id)?.colour ?? null;
      return colour === null ? neutralEventClasses : memberColourClasses[colour].event;
    };

    const renderEvent = (info: EventDisplayInfo) => {
      const isPrivate = eventsById.get(info.event.id)?.private ?? false;
      const inColumn = !info.event.allDay && info.view.type.startsWith("timeGrid");
      // The title comes first, so the event's accessible name starts with it; the time is drawn
      // before it. The spaces between the parts separate them in that name, and draw nothing.
      return (
        <span
          className={cn(
            "flex min-w-0 flex-1 gap-x-1.5 px-1.5 py-0.5",
            inColumn ? "flex-col" : "items-center",
          )}
        >
          <span className="min-w-0 truncate font-medium">{info.event.title}</span>
          {info.timeText !== "" && (
            <>
              {" "}
              <span className="order-first flex-none truncate tabular-nums">{info.timeText}</span>
            </>
          )}
          {isPrivate && (
            <>
              {" "}
              <span
                role="img"
                aria-label={privateLabel}
                className={cn("flex-none", inColumn ? "self-start" : "ms-auto")}
              >
                <Icon name="lock" size={14} />
              </span>
            </>
          )}
        </span>
      );
    };

    // The day number, in an accent circle today, and in the compact month the day's dots. When a
    // day can be picked FullCalendar makes this a link named by the full date (navLinks below);
    // otherwise it is hidden from screen readers, which read FullCalendar's own full date.
    const renderDayTop = (info: DayCellInfo) => {
      const day = dayOf(info.date);
      const dayDots: readonly MemberColour[] = compact ? (dots.get(day) ?? []) : [];
      return (
        <>
          <span
            ref={compact ? markPicked(day === pickedDate) : undefined}
            className={cn(
              "grid size-7 place-items-center rounded-full tabular-nums",
              info.isToday
                ? "bg-indicator font-semibold text-brand-foreground"
                : info.isOther && "text-subtle-foreground",
            )}
          >
            {info.dayNumberText}
          </span>
          {compact && (
            <span className="flex h-1.5 gap-0.5">
              {dayDots.map((colour) => (
                <span
                  key={colour}
                  data-dot={colour}
                  className={cn("size-1.5 rounded-full", memberColourClasses[colour].dot)}
                />
              ))}
            </span>
          )}
        </>
      );
    };

    // FullCalendar draws the day link around this content and takes no attributes for it, so the
    // picked day's link is marked `aria-current` from inside.
    const markPicked = (picked: boolean) => (element: HTMLElement | null) => {
      const link = element?.closest("[role=link]");
      if (picked) link?.setAttribute("aria-current", "true");
      else link?.removeAttribute("aria-current");
    };

    // The compact month's link (the whole cell top, a 44px row) or the month's day number, with a
    // 44px hit area (decision 0006). The picked day is tinted.
    const dayTopInnerClass = (info: DayCellInfo): string =>
      compact
        ? cn(
            "flex min-h-row w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md py-1",
            // Inset: the grid crops a ring drawn outside the cell.
            "transition-colors duration-fast ease-out hover:bg-accent focus-ring-inset",
            dayOf(info.date) === pickedDate && "bg-row-selected",
          )
        : cn(
            "rounded-full",
            slotsPickable &&
              "relative hit-area cursor-pointer transition-colors duration-fast ease-out hover:bg-accent",
          );

    const renderTimeGridDayHeader = (info: DayHeaderInfo) => (
      <span className="flex flex-col items-center gap-0.5 py-1">
        <span className="type-caption text-muted-foreground">{info.weekdayText}</span>
        <span
          className={cn(
            "grid size-8 place-items-center rounded-full type-card-title tabular-nums",
            info.isToday && "bg-indicator text-brand-foreground",
          )}
        >
          {info.dayNumberText}
        </span>
      </span>
    );

    return {
      plugins,
      timeZone: "UTC",
      locale,
      firstDay: 1,
      headerToolbar: false,
      editable: false,
      selectable: false,
      nowIndicator: true,
      dayMaxEvents: 3,
      fixedWeekCount: false,
      scrollTime: "07:00:00",
      slotDuration: "01:00:00",
      eventInteractive: true,
      eventDisplay: "block",
      eventTimeFormat: { hour: "numeric", minute: "2-digit" },
      slotHeaderFormat: { hour: "numeric", minute: "2-digit" },
      allDayText: allDayLabel,
      moreLinkText: (count: number) => callbacks.current.more(count),
      moreLinkHint: (count: number) => callbacks.current.more(count),
      noEventsText: noEvents,
      closeHint: close,
      timedText: timed,
      weekTextLong: week,
      eventsHint: eventsLabel,

      datesSet: (info: DatesSetInfo) => {
        // FullCalendar's end is exclusive.
        callbacks.current.onRangeChange({
          from: dayOf(info.start),
          to: dayOf(new Date(info.end.getTime() - DAY_MS)),
        });
      },
      eventClick: (info: EventClickInfo) => {
        callbacks.current.onEventOpen(info.event.id);
      },
      // Picking a time slot or a month day by pointer: on only with onSlotPick.
      ...(slotsPickable && !compact
        ? {
            dateClick: (info: DateClickInfo) => {
              // A month day's link has picked it already.
              if (info.jsEvent.target instanceof Element) {
                if (info.jsEvent.target.closest("[role=link]") !== null) return;
              }
              callbacks.current.onSlotPick?.(slotOf(info.date, info.allDay), info.allDay);
            },
          }
        : {}),

      // The frame and the grid's hairlines; FullCalendar's skeleton drops the doubled borders.
      viewClass: cn("rounded-lg border border-border bg-card text-foreground"),
      tableHeaderClass: cn("bg-card"),
      dayHeaderRowClass: cn("border border-border"),
      dayHeaderClass: (info) =>
        cn(
          "border border-border type-label text-muted-foreground",
          info.inPopover ? "items-start bg-muted" : "items-center",
          info.isToday && "text-indicator",
        ),
      // FullCalendar's skeleton zeroes the header cell's own padding: the inner element takes it.
      dayHeaderInnerClass: (info) => cn(info.inPopover ? "px-2 py-1" : "py-2"),
      dayHeaderDividerClass: cn("border-b border-border"),
      dayRowClass: cn("border border-border"),
      // A month row is tall enough for a few events, except the compact month's.
      dayCellClass: (info) =>
        cn(
          "border border-border",
          !compact && !info.inPopover && info.view.type === "dayGridMonth" && "min-h-24",
        ),
      dayCellTopClass: cn("flex justify-end", compact ? "p-0.5" : "p-1"),
      dayCellBottomClass: cn("min-h-1"),
      fillerClass: cn("border border-border"),

      eventClass: (info) =>
        cn(
          "cursor-pointer overflow-hidden rounded-xs border-s-4 type-body-sm",
          "transition-shadow duration-fast ease-out hover:shadow-sm focus-ring-inset",
          toneOf(info),
        ),
      eventContent: renderEvent,
      rowEventClass: cn("mx-0.5 mb-px"),
      columnEventClass: cn("ring-1 ring-card"),

      moreLinkClass: cn(
        "cursor-pointer rounded-xs text-muted-foreground transition-colors duration-fast ease-out hover:bg-accent hover:text-foreground focus-ring-inset",
      ),
      rowMoreLinkClass: cn("mx-0.5 px-1.5 type-body-sm"),
      columnMoreLinkClass: cn("bg-muted px-1 type-body-sm ring-1 ring-card"),
      popoverClass: cn(
        "min-w-56 overflow-hidden rounded-lg border border-border bg-popover text-foreground shadow-lg",
      ),
      popoverCloseClass: cn(
        // Inset: the popover clips to its corners.
        "relative hit-area me-1 grid size-7 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors duration-fast ease-out hover:bg-accent hover:text-foreground focus-ring-inset",
      ),
      popoverCloseContent,
      dayCellInnerClass: (info) => cn(info.inPopover && "p-1"),

      nowIndicatorLineClass: cn("border-t-2 border-indicator"),
      nowIndicatorDotClass: cn("-ms-1 -mt-1.5 size-2.5 rounded-full bg-indicator"),

      noEventsClass: cn("flex items-center justify-center"),
      noEventsInnerClass: cn("py-12 type-body text-muted-foreground"),

      views: {
        dayGrid: {
          dayCellTopContent: renderDayTop,
          dayCellTopInnerClass: dayTopInnerClass,
          // A day is picked through FullCalendar's day link: tabbable, named by the full date, and
          // opened with a tap, Enter or Space.
          navLinks: compact || slotsPickable,
          navLinkHint: "$0",
          navLinkDayClick: (picked: Date) => {
            const day = dayOf(picked);
            if (compact) callbacks.current.onDayPick?.(day);
            else callbacks.current.onSlotPick?.(day, true);
          },
        },
        timeGrid: {
          dayHeaderContent: renderTimeGridDayHeader,
          allDayHeaderClass: cn("items-center justify-end"),
          allDayHeaderInnerClass: cn("px-2 type-caption text-subtle-foreground"),
          allDayDividerClass: cn("border-y border-border bg-muted pb-0.5"),
          slotHeaderClass: cn("border border-border-subtle"),
          // The label's 44px row sets each hour's height: FullCalendar measures it (decision 0006).
          slotHeaderInnerClass: cn(
            "min-h-row px-2 type-caption text-subtle-foreground tabular-nums",
          ),
          slotHeaderDividerClass: cn("border-e border-border"),
          slotLaneClass: cn("border border-border-subtle"),
          dayLaneClass: cn("border border-border", slotsPickable && "cursor-pointer"),
          dayLaneInnerClass: (info) => cn(info.isNarrow ? "mx-px" : "ms-0.5 me-2"),
        },
        list: {
          listItemEventClass: cn("mx-2 my-1 min-h-row items-center"),
          listDayClass: cn("border-b border-border last:border-b-0"),
          listDayHeaderClass: cn("flex items-center justify-between bg-muted px-3"),
          listDayHeaderInnerClass: (info) =>
            cn(
              "min-h-row content-center type-label",
              info.isToday ? "text-indicator" : "text-muted-foreground",
            ),
        },
      },
    };
  }, [
    locale,
    allDayLabel,
    noEvents,
    close,
    timed,
    week,
    eventsLabel,
    privateLabel,
    compact,
    pickedDate,
    dots,
    eventsById,
    slotsPickable,
  ]);

  return (
    <div
      data-nha-calendar=""
      className={cn("min-w-0 type-body-sm text-foreground", timeGrid && "h-160")}
    >
      <FullCalendar
        ref={calendarRef}
        {...options}
        height={timeGrid ? "100%" : "auto"}
        initialView={fullCalendarViews[view]}
        initialDate={date}
        now={now}
        events={eventInputs}
      />
    </div>
  );
}
