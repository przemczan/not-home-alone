import type {
  CalendarBirthdayItem,
  CalendarOccurrence,
  CalendarOccurrenceItem,
} from "@nothomealone/contracts";
import type { CalendarViewEvent } from "@nothomealone/design-system";
import { coloursOf, type MemberColours } from "./member-colours.ts";
import { eventPath, memberPath } from "./paths.ts";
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

/** The cake a birthday is drawn with, before its name. */
export const BIRTHDAY_MARK = "🎂";

/** "Turns 8", in the screen's language, which the views add to a birthday whose age is known. */
export type TurnsLabel = (count: number) => string;

/** A birthday's title in the views: the cake, the name, and the age turned when it is known. */
function birthdayTitle(name: string, turns: number | null, turnsLabel: TurnsLabel): string {
  const title = `${BIRTHDAY_MARK} ${name}`;
  return turns === null ? title : `${title} · ${turnsLabel(turns)}`;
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

function eventViewOf(
  occurrence: CalendarOccurrence,
  shownZone: string,
  colours: MemberColours,
  turnsLabel: TurnsLabel,
): CalendarViewEvent {
  return {
    id: occurrenceAddress(occurrence),
    title:
      occurrence.category === "birthday"
        ? birthdayTitle(occurrence.title, occurrence.turns, turnsLabel)
        : occurrence.title,
    allDay: occurrence.allDay,
    ...timesOf(occurrence, shownZone),
    ...coloursOf(occurrence, colours),
    private: occurrence.private,
  };
}

/**
 * A member's profile birthday: their day, in their colour, opening their page, as it is changed
 * only in their profile.
 */
function birthdayViewOf(
  birthday: CalendarBirthdayItem,
  colours: MemberColours,
  turnsLabel: TurnsLabel,
): CalendarViewEvent {
  return {
    id: memberPath(birthday.memberId),
    title: birthdayTitle(birthday.displayName, birthday.turns, turnsLabel),
    allDay: true,
    start: birthday.date,
    end: addDays(birthday.date, 1),
    ...coloursOf(birthday, colours),
    private: false,
  };
}

/** What the family's own calendar holds: every kind of item but an outside calendar's event. */
type FamilyOccurrenceItem = Exclude<CalendarOccurrenceItem, { readonly kind: "outside" }>;

/**
 * The occurrences and profile birthdays as the views draw them, on the wall clock of `shownZone`,
 * each in the colour of the members it belongs to; its id is the address it opens at.
 */
export function viewEventsOf(
  items: readonly FamilyOccurrenceItem[],
  shownZone: string,
  colours: MemberColours,
  turnsLabel: TurnsLabel,
): readonly CalendarViewEvent[] {
  return items.map((item) =>
    item.kind === "birthday"
      ? birthdayViewOf(item, colours, turnsLabel)
      : eventViewOf(item, shownZone, colours, turnsLabel),
  );
}
