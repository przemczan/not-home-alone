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
  type MountInfo,
  type DayLaneInfo,
} from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import listPlugin from "@fullcalendar/react/list";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { cn } from "../../lib/cn.ts";
import { memberColourTones, type MemberColour } from "../../lib/memberColour.ts";
import { toCssLength } from "../../lib/toCssLength.ts";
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
 * An event in its member's colour: the tint, the text tone and the bar in the strong tone, from the
 * custom properties of memberColourTones() set on it (docs/design-system/decisions/0007-member-colours.md).
 */
const memberEventClasses =
  "bg-(--nha-member-tint) text-(--nha-member-text) border-(--nha-member-strong)";

/** An event without a member colour. */
const neutralEventClasses = "bg-neutral-subtle text-neutral-foreground border-border-strong";

/**
 * An outside calendar's event: outlined in its calendar's colour where a family event is filled, so
 * the two are told apart without colour.
 */
const outsideEventClasses = "border-2 bg-card text-foreground transition-colors hover:bg-accent";

/** Sets an event element's member colour as its custom properties, or clears them for none. */
function paintEvent(element: HTMLElement, colour: MemberColour | null) {
  const tones = colour === null ? undefined : memberColourTones(colour);
  const properties = {
    "--nha-member-strong": tones?.strong,
    "--nha-member-tint": tones?.tint,
    "--nha-member-text": tones?.text,
  };
  for (const [property, value] of Object.entries(properties)) {
    if (value === undefined) element.style.removeProperty(property);
    else element.style.setProperty(property, value);
  }
}

/** What a compact month day shows of an event: a dot in a member's colour, or an outside event's hollow square. */
interface DayMark {
  readonly shape: "dot" | "square";
  readonly colour: MemberColour | null;
}

function marksOf(event: CalendarViewEvent): readonly DayMark[] {
  return event.outsideCalendar === undefined
    ? event.dots.map((colour) => ({ shape: "dot", colour }))
    : [{ shape: "square", colour: event.colour }];
}

/** A compact month day shows at most this many marks, one per shape and colour. */
const MAX_MARKS = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The time grids' slot: one hour, which a click picks and the hover overlay fills. */
const SLOT_DURATION = "01:00:00";

/** The slot labels' format, which the hover overlay's "+ 17:00" repeats. */
const slotTimeFormat = { hour: "numeric", minute: "2-digit" } as const;

/** A time grid's day lane, marked when it mounts so the hover overlay can tell it from an all-day cell. */
const DAY_LANE_ATTRIBUTE = "data-nha-day-lane";

/**
 * The hovered slot of the time grids: where to draw it, in pixels of the calendar's own box, and
 * its time as the slot labels write it.
 */
interface HoveredSlot {
  readonly key: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
}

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

/** Each day's marks, in the order the events are given: each shape and colour once, at most MAX_MARKS. */
function marksByDay(events: readonly CalendarViewEvent[]): Map<string, readonly DayMark[]> {
  const byDay = new Map<string, DayMark[]>();
  for (const event of events) {
    for (const day of daysOf(event)) {
      const marks = byDay.get(day) ?? [];
      for (const mark of marksOf(event)) {
        const known = marks.some(
          ({ shape, colour }) => shape === mark.shape && colour === mark.colour,
        );
        if (marks.length < MAX_MARKS && !known) marks.push(mark);
      }
      byDay.set(day, marks);
    }
  }
  return byDay;
}

/** A day at most this wide, in px, as a phone's week has, has no room for an outside event's words. */
const NARROW_DAY_WIDTH = 64;

/** The longest event of a time grid whose time and calendar stay on one line: its height fits two. */
const TWO_LINES_MS = 60 * 60 * 1000;

/**
 * An outside calendar's event, with the feed icon and its calendar's name: the title, then the time
 * and the calendar under it, or in the list the time in its own column before both. Too narrow for
 * words, as in a phone's week, only the icon shows. The screen reader name always has the title,
 * the time and the calendar, and hovering shows the title and calendar in full.
 */
function OutsideEventContent({
  title,
  timeText,
  startText,
  calendar,
  outsideLabel,
  layout,
  oneLine,
  narrow,
}: {
  readonly title: string;
  readonly timeText: string;
  /** What is drawn for the time where its end doesn't fit; `timeText` is still read out. */
  readonly startText: string | undefined;
  readonly calendar: string;
  readonly outsideLabel: string;
  readonly layout: "row" | "column" | "list";
  /** Whether the time and the calendar must share a line, as the event is too short for two. */
  readonly oneLine: boolean;
  /** Whether the words are only read out, as the day is too narrow to draw them. */
  readonly narrow: boolean;
}) {
  const icon = (
    <Icon name="rss" size={14} className="flex-none text-(--nha-member-strong,currentColor)" />
  );
  const time = timeText !== "" && (
    <span className="flex-none whitespace-nowrap tabular-nums">
      {startText === undefined ? (
        timeText
      ) : (
        <>
          <span className="sr-only">{timeText}</span>
          <span aria-hidden="true">{startText}</span>
        </>
      )}
    </span>
  );
  const source = (
    <span className="min-w-0 truncate">
      {/* Named once where the calendar's own name isn't known. */}
      {calendar !== outsideLabel && <span className="sr-only">{outsideLabel} </span>}
      {calendar}
    </span>
  );
  const hint = `${title} · ${calendar}`;
  if (layout === "list") {
    return (
      <span title={hint} className="flex min-w-0 flex-1 items-center gap-x-1.5 px-2 py-1">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium">{title}</span>{" "}
          <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
            {icon}
            {source}
          </span>
        </span>{" "}
        <span className={listTimeClasses}>{timeText}</span>
      </span>
    );
  }
  return (
    <span
      title={hint}
      className={cn(
        "flex min-w-0 flex-1 flex-col px-1 leading-tight",
        layout === "row" && "justify-center",
      )}
    >
      <span className="flex min-w-0 items-center gap-1">
        <span className={cn("min-w-0 flex-1 truncate font-medium", narrow && "sr-only")}>
          {title}
        </span>{" "}
        {icon}
      </span>{" "}
      <span
        className={cn(
          "flex min-w-0 gap-x-1 text-muted-foreground",
          !oneLine && "flex-wrap",
          narrow && "sr-only",
        )}
      >
        {time} {source}
      </span>
    </span>
  );
}

/** The list's time column, as wide as the longest range, "10:00PM – 12:00AM", so titles line up. */
const listTimeClasses = "order-first min-w-34 flex-none truncate tabular-nums";

function sameSlot(a: HoveredSlot | null, b: HoveredSlot | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.key === b.key &&
    a.left === b.left &&
    a.top === b.top &&
    a.width === b.width &&
    a.height === b.height &&
    a.label === b.label
  );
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
   * The phone month: each day shows a dot per member colour of its events, and a hollow square per
   * outside calendar's colour, instead of event bars, and tapping a day calls `onDayPick`, for the
   * screen to list that day's events below.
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
 * private; an outside calendar's event is outlined instead of filled and names its calendar. Today
 * is marked in the accent. Weeks start on Monday, and times are wall-clock times of the zone the
 * screen shows. The screen draws the toolbar and keeps `view` and `date`.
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
  const { more, newEventOn } = labels;
  const callbacks = useRef({ onRangeChange, onEventOpen, onDayPick, onSlotPick, more, newEventOn });
  useLayoutEffect(() => {
    callbacks.current = { onRangeChange, onEventOpen, onDayPick, onSlotPick, more, newEventOn };
  });
  const { allDay: allDayLabel, noEvents, close, timed, week, events: eventsLabel } = labels;
  const privateLabel = labels.private;
  const outsideLabel = labels.outside;
  const slotsPickable = onSlotPick !== undefined;
  // The time grids scroll inside a fixed height, from scrollTime; the month and the list grow.
  const timeGrid = view === "week" || view === "day";
  // A month day takes the "+", hover fill, ring and pressed fill: it starts a new event.
  const daysPickable = slotsPickable && !compact;
  // Labelled with newEventOn only when the screen gives it (`$0` is FullCalendar's full date).
  const hasNewEventLabel = newEventOn !== undefined;

  const eventsById = useMemo(() => new Map(events.map((event) => [event.id, event])), [events]);
  // The events' elements as they mount, by event id: FullCalendar keeps an event's element when
  // only its colour changes, so the colour is painted on it again.
  const eventElements = useRef(new Map<string, Set<HTMLElement>>());
  useLayoutEffect(() => {
    for (const [id, elements] of eventElements.current) {
      for (const element of elements) paintEvent(element, eventsById.get(id)?.colour ?? null);
    }
  }, [eventsById]);
  const eventInputs = useMemo(
    (): EventInput[] =>
      compact
        ? []
        : events.map(({ id, title, start, end, allDay }) => ({ id, title, start, end, allDay })),
    [events, compact],
  );
  const marks = useMemo(
    () => (compact ? marksByDay(events) : new Map<string, readonly DayMark[]>()),
    [events, compact],
  );

  const options = useMemo((): CalendarOptions => {
    const colourOf = (info: EventDisplayInfo): MemberColour | null =>
      eventsById.get(info.event.id)?.colour ?? null;

    const renderEvent = (info: EventDisplayInfo) => {
      const event = eventsById.get(info.event.id);
      const isPrivate = event?.private ?? false;
      const inColumn = !info.event.allDay && info.view.type.startsWith("timeGrid");
      const inList = info.view.type.startsWith("list");
      if (event?.outsideCalendar !== undefined) {
        return (
          <OutsideEventContent
            title={event.title}
            timeText={info.timeText}
            // A week's day has no room for the end beside the calendar, and the box shows it.
            startText={
              info.view.type === "timeGridWeek" && !event.allDay && info.isStart
                ? info.view.calendar.formatDate(`${event.start}Z`, slotTimeFormat)
                : undefined
            }
            calendar={event.outsideCalendar}
            outsideLabel={outsideLabel}
            narrow={info.isNarrow && info.view.type.startsWith("timeGrid")}
            layout={inList ? "list" : inColumn ? "column" : "row"}
            oneLine={!inColumn || wallClockMs(event.end) - wallClockMs(event.start) <= TWO_LINES_MS}
          />
        );
      }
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
              <span
                className={inList ? listTimeClasses : "order-first flex-none truncate tabular-nums"}
              >
                {info.timeText}
              </span>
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

    // The day number, in a brand circle today, and in the compact month the day's marks. When a
    // day can be picked FullCalendar makes this a link named by the full date (navLinks below);
    // otherwise it is hidden from screen readers, which read FullCalendar's own full date. A month
    // day that starts an event leads with the "+", shown while the day is hovered or its link
    // focused; the link's name already says what it does.
    const renderDayTop = (info: DayCellInfo) => {
      const day = dayOf(info.date);
      const dayMarks = marks.get(day) ?? [];
      return (
        <>
          {daysPickable && !info.inPopover && (
            <span
              data-day-add=""
              aria-hidden="true"
              className={cn(
                "grid size-7 place-items-center rounded-sm text-muted-foreground opacity-0",
                "transition-opacity duration-fast ease-out",
                "group-hover/day:opacity-100 in-focus-visible:opacity-100",
              )}
            >
              <Icon name="plus" size={16} />
            </span>
          )}
          <span
            ref={compact ? markPicked(day === pickedDate) : undefined}
            className={cn(
              "grid size-7 place-items-center rounded-full tabular-nums",
              info.isToday
                ? "bg-brand font-semibold text-brand-foreground"
                : info.isOther && "text-subtle-foreground",
            )}
          >
            {info.dayNumberText}
          </span>
          {compact && (
            <span className="flex h-1.5 gap-0.5">
              {dayMarks.map(({ shape, colour }) => (
                <span
                  key={`${shape} ${colour ?? ""}`}
                  {...{ [`data-${shape}`]: colour ?? "" }}
                  className={cn(
                    "size-1.5",
                    shape === "dot"
                      ? "rounded-full bg-(--nha-member-strong)"
                      : "border border-solid border-(--nha-member-strong,var(--nha-muted-foreground))",
                  )}
                  style={{
                    "--nha-member-strong":
                      colour === null ? undefined : memberColourTones(colour).strong,
                  }}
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

    // The compact month's link (the whole cell top, a 44px row) or the month's day top, with a
    // 44px hit area (decision 0006). The picked day is tinted. A month day's link spans the top
    // row, "+" at the start and the number at the end; the day around it draws its hover, pressed
    // fill and focus ring, so the link draws no outline of its own.
    const dayTopInnerClass = (info: DayCellInfo): string =>
      compact
        ? cn(
            "flex min-h-row w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md py-1",
            // Inset: the grid crops a ring drawn outside the cell.
            "transition-colors duration-fast ease-out hover:bg-accent focus-ring-inset",
            dayOf(info.date) === pickedDate && "bg-row-selected",
          )
        : daysPickable && !info.inPopover
          ? cn(
              "relative hit-area flex flex-1 cursor-pointer items-center justify-between rounded-sm",
              "focus-visible:outline-none",
            )
          : cn("rounded-full");

    const renderTimeGridDayHeader = (info: DayHeaderInfo) => (
      <span className="flex flex-col items-center gap-0.5 py-1">
        <span className="type-label text-muted-foreground">{info.weekdayText}</span>
        <span
          className={cn(
            "grid size-8 place-items-center rounded-full type-card-title tabular-nums",
            info.isToday && "bg-brand text-brand-foreground",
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
      slotDuration: SLOT_DURATION,
      dayNarrowWidth: NARROW_DAY_WIDTH,
      eventInteractive: true,
      eventDisplay: "block",
      eventTimeFormat: { hour: "numeric", minute: "2-digit" },
      slotHeaderFormat: slotTimeFormat,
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

      // The grid's hairlines; FullCalendar's skeleton drops the doubled borders. The screen's Card
      // is the frame, so the view draws no border or fill of its own: the time grid's transparent
      // body also lets the hovered slot, drawn beneath it, show through.
      viewClass: cn("text-foreground"),
      tableHeaderClass: cn("bg-card"),
      dayHeaderRowClass: cn("border border-border"),
      // The month's weekday names sit at the start of their column, the weekend's quieter.
      dayHeaderClass: (info) =>
        cn(
          "border border-border type-label",
          info.inPopover
            ? "items-start bg-muted text-muted-foreground"
            : info.view.type === "dayGridMonth"
              ? cn(
                  "items-start",
                  info.dow === 0 || info.dow === 6
                    ? "text-subtle-foreground"
                    : "text-muted-foreground",
                )
              : "items-center text-muted-foreground",
        ),
      // FullCalendar's skeleton zeroes the header cell's own padding: the inner element takes it.
      dayHeaderInnerClass: (info) =>
        cn(
          info.inPopover
            ? "px-2 py-1"
            : info.view.type === "dayGridMonth"
              ? "px-3 pt-3 pb-2.5"
              : "py-2",
        ),
      dayHeaderDividerClass: cn("border-b border-border"),
      dayRowClass: cn("border border-border"),
      // A month row is tall enough for a few events, except the compact month's; days of the
      // months around are tinted. A day that starts an event fills on hover (Tailwind's hover
      // applies on hover devices only) and while pressed, and its link's keyboard focus draws an
      // inset ring on the whole day: inset, so the card's clipping never cuts it.
      dayCellClass: (info) => {
        const monthDay = !info.inPopover && info.view.type === "dayGridMonth";
        return cn(
          "border border-border",
          monthDay && !compact && "min-h-32",
          monthDay && !compact && info.isOther && "bg-muted/50",
          monthDay &&
            daysPickable &&
            cn(
              "group/day hover:cursor-pointer transition-colors duration-fast ease-out",
              "hover:bg-accent active:bg-accent-pressed",
              "has-[[role=link]:focus-visible]:inset-ring-2 has-[[role=link]:focus-visible]:inset-ring-ring",
            ),
        );
      },
      // The compact month's link fills its cell, so a phone's seventh of the width is still 44px.
      dayCellTopClass: cn("flex justify-end", compact ? "p-0" : "px-1.5 pt-1.5 pb-0.5"),
      dayCellBottomClass: cn("min-h-1"),
      fillerClass: cn("border border-border"),

      eventClass: (info) =>
        cn(
          "cursor-pointer overflow-hidden rounded-xs type-body-sm duration-fast ease-out focus-ring-inset",
          eventsById.get(info.event.id)?.outsideCalendar === undefined
            ? cn(
                "border-s-4 transition-shadow hover:shadow-sm",
                colourOf(info) === null ? neutralEventClasses : memberEventClasses,
              )
            : cn(
                outsideEventClasses,
                colourOf(info) === null ? "border-border-strong" : "border-(--nha-member-strong)",
              ),
        ),
      // FullCalendar takes classes for the event's own element, not a style, so its colour's
      // custom properties are set on it here, and again by the effect below when colours change.
      eventDidMount: (info: MountInfo<EventDisplayInfo>) => {
        const elements = eventElements.current.get(info.event.id) ?? new Set();
        eventElements.current.set(info.event.id, elements.add(info.el));
        paintEvent(info.el, colourOf(info));
      },
      eventWillUnmount: (info: MountInfo<EventDisplayInfo>) => {
        eventElements.current.get(info.event.id)?.delete(info.el);
      },
      eventContent: renderEvent,
      // A month's event and its "+N more" are 44px rows, as every tappable row is (decision 0006).
      rowEventClass: (info) =>
        cn(
          "mx-0.5 mb-px min-h-row items-center",
          // An outline stays open where the event goes on in the week before or after.
          eventsById.get(info.event.id)?.outsideCalendar !== undefined && [
            !info.isStart && "ms-0 rounded-s-none border-s-0",
            !info.isEnd && "me-0 rounded-e-none border-e-0",
          ],
        ),
      columnEventClass: cn("ring-1 ring-card"),

      moreLinkClass: cn(
        "cursor-pointer rounded-xs text-muted-foreground transition-colors duration-fast ease-out hover:bg-accent hover:text-foreground focus-ring-inset",
      ),
      rowMoreLinkClass: cn("mx-0.5 flex min-h-row items-center px-1.5 type-body-sm"),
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
          navLinkHint:
            !compact && hasNewEventLabel
              ? (dateText: string) => callbacks.current.newEventOn?.(dateText) ?? dateText
              : "$0",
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
          dayLaneClass: cn("border border-border", slotsPickable && "hover:cursor-pointer"),
          // Marked for the hovered slot, which finds the lane under the pointer by it.
          dayLaneDidMount: (info: MountInfo<DayLaneInfo>) => {
            info.el.setAttribute(DAY_LANE_ATTRIBUTE, dayOf(info.date));
          },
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
    outsideLabel,
    compact,
    pickedDate,
    marks,
    eventsById,
    slotsPickable,
    daysPickable,
    hasNewEventLabel,
  ]);

  // The hovered hour of the hovered day in the time grids, only where a click starts an event and
  // only for a mouse (a touch has no hover). FullCalendar has no hook for content in a day lane,
  // so it is drawn here, beneath FullCalendar's transparent body: events and the now line stay
  // above it, and the opaque sticky header covers it when the slot scrolls under.
  const [hoveredSlot, setHoveredSlot] = useState<HoveredSlot | null>(null);
  const slotsHoverable = slotsPickable && timeGrid && !compact;

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const hovered = event.pointerType === "mouse" ? slotUnder(event) : null;
    setHoveredSlot((current) => (sameSlot(current, hovered) ? current : hovered));
  };

  // The slot is found by the pointer's height among the slot rows, each one slotDuration long, so
  // it snaps to them; its time is written as FullCalendar writes the slot labels.
  const slotUnder = (event: ReactPointerEvent<HTMLDivElement>): HoveredSlot | null => {
    const target = event.target instanceof Element ? event.target : null;
    const lane = target?.closest<HTMLElement>(`[${DAY_LANE_ATTRIBUTE}]`) ?? null;
    // Events and links keep their own hover.
    if (lane === null || target?.closest("[role=button], [role=link], a") != null) return null;
    const day = lane.getAttribute(DAY_LANE_ATTRIBUTE) ?? "";
    const y = event.clientY;
    const slot = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-time]")).find(
      (row) => {
        const { top, bottom } = row.getBoundingClientRect();
        return top <= y && y < bottom;
      },
    );
    const time = slot?.getAttribute("data-time")?.slice(0, 5);
    const api = calendarRef.current?.getApi();
    if (slot === undefined || time === undefined || api === undefined) return null;
    const box = event.currentTarget.getBoundingClientRect();
    const laneBox = lane.getBoundingClientRect();
    const slotBox = slot.getBoundingClientRect();
    // Kept inside the calendar's box, which the last slot can pass when the grid is scrolled.
    const top = Math.max(slotBox.top - box.top, 0);
    const bottom = Math.min(slotBox.bottom - box.top, box.height);
    return {
      key: `${day}T${time}`,
      left: laneBox.left - box.left,
      top,
      width: laneBox.width,
      height: Math.max(bottom - top, 0),
      label: api.formatDate(`${day}T${time}:00Z`, slotTimeFormat),
    };
  };

  return (
    <div
      data-nha-calendar=""
      className={cn("relative isolate min-w-0 type-body-sm text-foreground", timeGrid && "h-160")}
      {...(slotsHoverable
        ? {
            onPointerMove: handlePointerMove,
            onPointerLeave: () => setHoveredSlot(null),
            // A scroll moves the slots under a still pointer.
            onScrollCapture: () => setHoveredSlot(null),
          }
        : {})}
    >
      {slotsHoverable && hoveredSlot !== null && (
        <div
          data-hovered-slot={hoveredSlot.key}
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute hidden bg-accent [@media(hover:hover)]:block",
            "top-(--nha-slot-y) left-(--nha-slot-x) h-(--nha-slot-h) w-(--nha-slot-w)",
          )}
          // Custom properties only, which the CSP lets through (the test in test/csp-safe).
          style={{
            "--nha-slot-x": toCssLength(hoveredSlot.left),
            "--nha-slot-y": toCssLength(hoveredSlot.top),
            "--nha-slot-w": toCssLength(hoveredSlot.width),
            "--nha-slot-h": toCssLength(hoveredSlot.height),
          }}
        >
          <span className="absolute start-2 top-1.5 inline-flex items-center gap-1 type-label text-muted-foreground tabular-nums">
            <Icon name="plus" size={16} />
            {hoveredSlot.label}
          </span>
        </div>
      )}
      {/* Positioned, so it paints over the hovered slot, which comes first. */}
      <div className={cn("relative", timeGrid && "h-full")}>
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
    </div>
  );
}
