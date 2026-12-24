import type {
  CalendarBirthdayItem,
  CalendarOccurrence,
  CalendarOccurrenceItem,
  OutsideCalendar,
  OutsideOccurrence,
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

/** An event as the views draw it, with the item it is drawn from, whose kind says how it opens. */
export type CalendarScreenEvent = FamilyScreenEvent | OutsideScreenEvent;

/** The family's own event or a profile birthday: its id is the address it opens at. */
interface FamilyScreenEvent extends CalendarViewEvent {
  readonly item: CalendarOccurrence | CalendarBirthdayItem;
}

/** An outside calendar's event: it has no address, and opens in place from its item. */
export interface OutsideScreenEvent extends CalendarViewEvent {
  readonly item: OutsideOccurrence;
  readonly outsideCalendar: string;
}

export function isOutsideEvent(event: CalendarScreenEvent): event is OutsideScreenEvent {
  return event.item.kind === "outside";
}

/** What the views need besides the items to draw them. */
export interface ScreenEventLook {
  readonly shownZone: string;
  readonly colours: MemberColours;
  readonly turnsLabel: TurnsLabel;
  /** The outside calendars the member sees; none while they load or when they failed to. */
  readonly outsideCalendars: readonly Pick<OutsideCalendar, "id" | "name" | "colour" | "hidden">[];
  /** Stands in for an outside calendar's name while its calendar isn't known. */
  readonly unnamedCalendar: string;
  /** Stands in for the title of an outside event that has none. */
  readonly noTitle: string;
}

function timesOf(
  occurrence: CalendarOccurrence | OutsideOccurrence,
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
  { shownZone, colours, turnsLabel }: ScreenEventLook,
): FamilyScreenEvent {
  return {
    item: occurrence,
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
  { colours, turnsLabel }: ScreenEventLook,
): FamilyScreenEvent {
  return {
    item: birthday,
    id: memberPath(birthday.memberId),
    title: birthdayTitle(birthday.displayName, birthday.turns, turnsLabel),
    allDay: true,
    start: birthday.date,
    end: addDays(birthday.date, 1),
    ...coloursOf(birthday, colours),
    private: false,
  };
}

/** An outside calendar's event, in its calendar's colour and with its name. */
function outsideViewOf(
  occurrence: OutsideOccurrence,
  { shownZone, outsideCalendars, unnamedCalendar, noTitle }: ScreenEventLook,
): OutsideScreenEvent {
  const calendar = outsideCalendars.find(({ id }) => id === occurrence.calendarId);
  return {
    item: occurrence,
    // Never an address, whatever the server's id is.
    id: `outside:${occurrence.id}`,
    title: occurrence.title.trim() === "" ? noTitle : occurrence.title,
    allDay: occurrence.allDay,
    ...timesOf(occurrence, shownZone),
    colour: calendar?.colour ?? null,
    dots: [],
    private: false,
    outsideCalendar: calendar?.name ?? unnamedCalendar,
  };
}

function screenEventOf(item: CalendarOccurrenceItem, look: ScreenEventLook): CalendarScreenEvent {
  switch (item.kind) {
    case "birthday":
      return birthdayViewOf(item, look);
    case "outside":
      return outsideViewOf(item, look);
    default:
      return eventViewOf(item, look);
  }
}

/**
 * The occurrences, profile birthdays and outside calendars' events as the views draw them, on the
 * wall clock of the zone shown. The server leaves a hidden calendar's events out; those still here
 * from before it was hidden are dropped at once.
 */
export function viewEventsOf(
  items: readonly CalendarOccurrenceItem[],
  look: ScreenEventLook,
): readonly CalendarScreenEvent[] {
  const hidden = new Set(look.outsideCalendars.filter((each) => each.hidden).map(({ id }) => id));
  return items
    .filter((item) => item.kind !== "outside" || !hidden.has(item.calendarId))
    .map((item) => screenEventOf(item, look));
}
