import type { MemberColour } from "../../lib/memberColour.ts";

/** The views the calendar shows: a time grid of a day or a week, a month grid, or a list. */
export const calendarViewKinds = ["month", "week", "day", "list"] as const;
export type CalendarViewKind = (typeof calendarViewKinds)[number];

/**
 * One event as the calendar draws it. Times are wall-clock times of the zone the screen shows,
 * never moments: `YYYY-MM-DDTHH:mm` for a timed event, `YYYY-MM-DD` for an all-day one, whose
 * `end` is the day after its last (exclusive).
 */
export interface CalendarViewEvent {
  /** Unique among the events given; `onEventOpen` answers it. */
  readonly id: string;
  readonly title: string;
  readonly start: string;
  readonly end: string;
  readonly allDay: boolean;
  /** The colour of its tint, text tone and bar, or of an outside event's outline; null for the neutral tone. */
  readonly colour: MemberColour | null;
  /** A dot per member taking part, for the compact month. */
  readonly dots: readonly MemberColour[];
  /** Whether it shows the lock of a private event. */
  readonly private: boolean;
  /**
   * The name of the outside calendar it is from, which is drawn with it and read out; the event is
   * then outlined instead of filled. Left out for the family's own.
   */
  readonly outsideCalendar?: string;
}

/** The words the calendar shows, in the screen's language. */
export interface CalendarViewLabels {
  /** The all-day row's heading in the time grids. */
  readonly allDay: string;
  /** The link to a day's hidden events: "+2 more". */
  readonly more: (count: number) => string;
  /** The list view without events. */
  readonly noEvents: string;
  /** The lock's name on a private event. */
  readonly private: string;
  /** What an outside calendar's event is called in its screen reader name, before its calendar's name. */
  readonly outside: string;
  /** The close button's name on the popover of a day's hidden events. */
  readonly close: string;
  /** The screen reader name of the time grids' timed area, below the all-day row. */
  readonly timed: string;
  /** The word before a week's number in a month row's screen reader name: "Week" 49. */
  readonly week: string;
  /** The screen reader name of a day's list of events in the list view. */
  readonly events: string;
  /**
   * With `onSlotPick`, the screen reader name of a month day's link, which starts a new event on
   * it: "New event on December 18, 2026". It gets the full date as FullCalendar writes it in the
   * screen's language. Without it the link is named by the date alone.
   */
  readonly newEventOn?: (date: string) => string;
}

/** The days the view shows, both included, `YYYY-MM-DD`. */
export interface CalendarViewRange {
  readonly from: string;
  readonly to: string;
}
