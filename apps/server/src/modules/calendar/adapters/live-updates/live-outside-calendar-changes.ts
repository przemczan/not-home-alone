import { outsideCalendarChangedEvent, type CalendarLiveEvent } from "@nothomealone/contracts";
import type { LiveEvents } from "../../../../platform/live-updates/live-events.ts";
import type { OutsideCalendar } from "../../domain/outside-calendar.ts";
import type { OutsideCalendarChanges } from "../../ports/outside-calendar-changes.ts";
import { audienceOf } from "./live-calendar-changes.ts";

/** Sends outside calendars' changes to open screens as one live event, by the calendar's id alone. */
export class LiveOutsideCalendarChanges implements OutsideCalendarChanges {
  readonly #events: LiveEvents<CalendarLiveEvent>;

  constructor(events: LiveEvents<CalendarLiveEvent>) {
    this.#events = events;
  }

  changed(calendar: Pick<OutsideCalendar, "id" | "ownerId" | "private">): void {
    this.#events.publish(
      { type: outsideCalendarChangedEvent.type, calendarId: calendar.id },
      audienceOf(calendar),
    );
  }

  hiddenChanged(calendarId: string, memberId: string): void {
    this.#events.publish(
      { type: outsideCalendarChangedEvent.type, calendarId },
      { audience: { kind: "members", memberIds: [memberId] } },
    );
  }
}
