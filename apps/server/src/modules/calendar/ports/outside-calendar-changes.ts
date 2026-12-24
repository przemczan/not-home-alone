import type { OutsideCalendar } from "../domain/outside-calendar.ts";

/** Tells open screens, once a change has committed, which outside calendar to fetch again. */
export interface OutsideCalendarChanges {
  /** The calendar or its events changed, for everyone who sees it: a private one's owner alone. */
  changed(calendar: Pick<OutsideCalendar, "id" | "ownerId" | "private">): void;
  /** The member hid or showed the calendar, which only their own screens show. */
  hiddenChanged(calendarId: string, memberId: string): void;
}
