import type { CalendarOccurrence } from "@nothomealone/contracts";
import type { CalendarViewEvent } from "@nothomealone/design-system";
import { coloursOf, type MemberColours } from "./member-colours.ts";
import { eventPath } from "./paths.ts";
import { addDays, wallClockIn } from "./time.ts";

/**
 * The views draw wall-clock times of the zone shown, never moments (design-system CalendarView), so
 * the times of the device's or the family's clock show whatever the browser's own zone.
 */

/** The wall clock in `timeZone` at `instant`, as the views take it: `YYYY-MM-DDTHH:mm`. */
export function wallClockTimeIn(instant: Date, timeZone: string): string {
  const { date, time } = wallClockIn(instant, timeZone);
  return `${date}T${time}`;
}

/**
 * The list holds events alone so far; another kind, such as a birthday, brings its own mapping
 * rather than being drawn as an event.
 */
function isEvent(item: { readonly kind: string }): boolean {
  return item.kind === "event";
}

/** Where an occurrence opens: its event's screen at that occurrence, unique among the shown. */
export function occurrenceAddress(occurrence: CalendarOccurrence): string {
  return eventPath(occurrence.eventId, occurrence.occurrence);
}

function timesOf(
  occurrence: CalendarOccurrence,
  shownZone: string,
): Pick<CalendarViewEvent, "start" | "end"> {
  if (occurrence.allDay || occurrence.startsAt === null || occurrence.endsAt === null) {
    // The dates stay as they are everywhere; the views' end is the day after the last.
    return { start: occurrence.start.slice(0, 10), end: addDays(occurrence.end.slice(0, 10), 1) };
  }
  return {
    start: wallClockTimeIn(new Date(occurrence.startsAt), shownZone),
    end: wallClockTimeIn(new Date(occurrence.endsAt), shownZone),
  };
}

/**
 * The occurrences as the views draw them, on the wall clock of `shownZone`, each in the colour of
 * the members it belongs to; its id is the address it opens at.
 */
export function viewEventsOf(
  occurrences: readonly CalendarOccurrence[],
  shownZone: string,
  colours: MemberColours,
): readonly CalendarViewEvent[] {
  return occurrences.filter(isEvent).map((occurrence) => ({
    id: occurrenceAddress(occurrence),
    title: occurrence.title,
    allDay: occurrence.allDay,
    ...timesOf(occurrence, shownZone),
    ...coloursOf(occurrence, colours),
    private: occurrence.private,
  }));
}
