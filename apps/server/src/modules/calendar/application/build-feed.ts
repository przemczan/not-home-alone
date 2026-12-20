import { Temporal } from "temporal-polyfill";
import { profileBirthdaySeries, type ProfileBirthday } from "../domain/birthdays.ts";
import type {
  CalendarEvent,
  ChangedOccurrence,
  EventFields,
  EventSeries,
  PlaceLink,
} from "../domain/event.ts";
import { addDays, addDuration, durationOf, instantOf, isTimeZone } from "../domain/event-time.ts";
import {
  component,
  dateValue,
  localDateTimeValue,
  property,
  serialize,
  textProperty,
  utcDateTimeValue,
} from "../domain/ical-writer.ts";
import { hasOccurrencesLeft, lastOccurrenceKey, toRRule } from "../domain/recurrence.ts";
import { timeZoneBlock } from "../domain/time-zone-blocks.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { Members } from "../ports/members.ts";
import type { PlaceLinks } from "../ports/place-links.ts";

/** What a feed is read from, each through the module's connection. */
export interface FeedSources {
  readonly events: Pick<EventRepository, "seenFrom">;
  readonly members: Pick<Members, "list">;
  readonly placeLinks: PlaceLinks;
}

/** Whose feed, and how it is written. */
export interface FeedRequest {
  readonly familyId: string;
  /** The member whose link it is: the feed holds what they may see. */
  readonly memberId: string;
  /** Their role, which their place links are resolved with, as they would see them. */
  readonly role: "parent" | "child";
  /** Only the events they take part in, and every profile birthday. */
  readonly onlyTakingPart: boolean;
  /** The calendar's name in the phone, as X-WR-CALNAME. */
  readonly calendarName: string;
  /** The instance's host name, after `@` in every UID. */
  readonly host: string;
  /** Nothing that ended more than a year before it goes in. */
  readonly now: Date;
}

/** A feed, written. */
export interface BuiltFeed {
  /** The iCalendar file, CRLF line ends, the same bytes for the same data. */
  readonly body: string;
  /** The zones events use that the VTIMEZONE library lacks, so went with no block; to log. */
  readonly zonesWithoutBlock: readonly string[];
}

const PRODUCT_ID = "-//NotHomeAlone//Calendar//EN";
/** How often a phone should read the feed again. */
const REFRESH = "PT1H";
/**
 * A profile birthday's DTSTAMP: the profile keeps no time its birthday was changed, and the time
 * now would change the body, and so its ETag, on every read.
 */
const PROFILE_BIRTHDAY_STAMP = "19700101T000000Z";
/** A profile birthday without its year starts in the first year from this one that has its date. */
const UNKNOWN_BIRTH_YEAR = 1970;
/** Leap years come at most 8 years apart (1896 to 1904), so 29 February is found within 9. */
const LEAP_YEAR_SEARCH = 9;
/** The zone a time without one, and an all-day event's days, are placed in to compare moments. */
const UTC = "UTC";

/** One VEVENT of the feed, with what it is sorted by and the zones its times name. */
interface FeedEntry {
  readonly uid: string;
  /** Its RECURRENCE-ID's value, empty for an event or a series. */
  readonly recurrenceId: string;
  readonly zones: readonly string[];
  readonly lines: readonly string[];
}

/** Who the feed is for and from when; what each entry is worked out with. */
interface FeedScope {
  readonly request: FeedRequest;
  /** A year before now: nothing that ended before it goes in. */
  readonly cutoff: Date;
  /** An event's place, as LOCATION writes it. */
  readonly placeOf: (fields: Pick<EventFields, "place" | "placeLink">) => string;
}

/** The member's feed (docs/calendar/spec.md#the-ical-feed). */
export function buildFeed(sources: FeedSources, request: FeedRequest): BuiltFeed {
  const scope: FeedScope = {
    request,
    cutoff: yearBefore(request.now),
    placeOf: placesFor(sources.placeLinks, request),
  };
  const entries = [
    ...sources.events
      .seenFrom(request.familyId, request.memberId, scope.cutoff)
      .flatMap((series) => seriesEntries(series, scope)),
    ...profileBirthdaySeries(sources.members.list()).map((birthday) =>
      birthdayEntry(birthday, request.host),
    ),
  ].toSorted(byUidThenRecurrence);
  const zones = [...new Set(entries.flatMap((entry) => entry.zones))].toSorted(byText);
  const blocks = zones.map((zone) => ({ zone, block: timeZoneBlock(zone) }));
  const lines = component("VCALENDAR", [
    ...header(request.calendarName),
    ...blocks.flatMap(({ block }) => block ?? []),
    ...entries.flatMap((entry) => entry.lines),
  ]);
  return {
    body: serialize(lines),
    zonesWithoutBlock: blocks.filter(({ block }) => block === undefined).map(({ zone }) => zone),
  };
}

function header(calendarName: string): string[] {
  return [
    property("PRODID", PRODUCT_ID),
    property("VERSION", "2.0"),
    property("CALSCALE", "GREGORIAN"),
    property("METHOD", "PUBLISH"),
    textProperty("X-WR-CALNAME", calendarName),
    property("REFRESH-INTERVAL", REFRESH, { VALUE: "DURATION" }),
    property("X-PUBLISHED-TTL", REFRESH),
  ];
}

/**
 * An event's place as the feed's member sees it: its text, or its link's title while they may
 * open the item, else none. Each item is resolved once a feed. Being an admin adds nothing to a
 * module permission, so the member is resolved as one who isn't.
 */
function placesFor(
  placeLinks: PlaceLinks,
  request: FeedRequest,
): (fields: Pick<EventFields, "place" | "placeLink">) => string {
  const member = { memberId: request.memberId, role: request.role, isAdmin: false };
  const titles = new Map<string, string>();
  const titleOf = (link: PlaceLink): string => {
    const key = `${link.module}:${link.itemId}`;
    let title = titles.get(key);
    if (title === undefined) {
      title = placeLinks.availableTitle(member, link) ?? "";
      titles.set(key, title);
    }
    return title;
  };
  return (fields) =>
    fields.place !== "" || fields.placeLink === null ? fields.place : titleOf(fields.placeLink);
}

function yearBefore(now: Date): Date {
  const instant = Temporal.Instant.fromEpochMilliseconds(now.getTime());
  return new Date(instant.toZonedDateTimeISO(UTC).subtract({ years: 1 }).epochMilliseconds);
}

/**
 * The entries of an event or a series: none once its last occurrence ended before the cut-off.
 * Changed occurrences and occurrences deleted alone from before the cut-off are left out, as the
 * phone has no use for them. With `onlyTakingPart`, a changed occurrence the member doesn't take
 * part in is deleted from the series they do take part in, and one they take part in, of a series
 * they don't, goes in as an event of its own: a RECURRENCE-ID without its series is one phones
 * read badly.
 */
function seriesEntries(series: EventSeries, scope: FeedScope): FeedEntry[] {
  const { event } = series;
  if (!endsFrom(event, scope.cutoff) || !hasOccurrencesLeft(series)) return [];
  if (event.repeat === null) return takesPart(event, scope) ? [eventEntry(event, [], scope)] : [];
  const recent = (key: string): boolean => startMoment(event, key) >= scope.cutoff;
  const changes = series.changedOccurrences.filter(
    (one) => !series.exclusions.includes(one.originalStart) && recent(one.originalStart),
  );
  const shown = changes.filter((one) => takesPart(one, scope));
  if (!takesPart(event, scope)) return shown.map((one) => detachedEntry(event, one, scope));
  const hidden = changes.filter((one) => !takesPart(one, scope)).map((one) => one.originalStart);
  const deleted = [...series.exclusions.filter(recent), ...hidden].toSorted(byText);
  return [
    eventEntry(event, deleted, scope),
    ...shown.map((one) => changedEntry(event, one, scope)),
  ];
}

function takesPart(fields: EventFields, scope: FeedScope): boolean {
  return !scope.request.onlyTakingPart || fields.participantIds.includes(scope.request.memberId);
}

/** Whether the event's last occurrence ends at or after the moment; one that never ends always does. */
function endsFrom(event: CalendarEvent, moment: Date): boolean {
  const last = lastOccurrenceKey(event);
  return last === null || endMoment(event, addDuration(last, durationOf(event))) >= moment;
}

/**
 * The moment a start falls on: an all-day one's day starts at 00:00 UTC, having no zone. A zone
 * `Intl` no longer knows is read as UTC, at most 14 hours off, rather than losing the feed.
 */
function startMoment(fields: Pick<EventFields, "allDay" | "timeZone">, local: string): Date {
  const zone = fields.allDay || fields.timeZone === null ? UTC : fields.timeZone;
  return instantOf(local, isTimeZone(zone) ? zone : UTC);
}

/** The moment an end falls on: an all-day one's last day ends at 00:00 UTC the day after it. */
function endMoment(fields: Pick<EventFields, "allDay" | "timeZone">, local: string): Date {
  return fields.allDay ? instantOf(addDays(local, 1), UTC) : startMoment(fields, local);
}

/** An event, or a series with its RRULE and the keys deleted from it as EXDATEs. */
function eventEntry(event: CalendarEvent, deleted: readonly string[], scope: FeedScope): FeedEntry {
  const repeat = event.repeat === null ? [] : [property("RRULE", toRRule(event.repeat, event))];
  return {
    uid: uidOf(event.id, scope.request.host),
    recurrenceId: "",
    zones: zonesOf(event),
    lines: component("VEVENT", [
      ...identity(event.id, event.updatedAt, scope.request.host),
      ...times(event),
      ...repeat,
      ...deleted.map((key) => timeProperty("EXDATE", key, event)),
      ...fieldsOf(event, event.private, scope),
    ]),
  };
}

/** A changed occurrence: the series' UID with the RECURRENCE-ID of its original start. */
function changedEntry(event: CalendarEvent, one: ChangedOccurrence, scope: FeedScope): FeedEntry {
  const recurrenceId = timeProperty("RECURRENCE-ID", one.originalStart, event);
  return {
    uid: uidOf(event.id, scope.request.host),
    recurrenceId: one.originalStart,
    zones: [...zonesOf(event), ...zonesOf(one)],
    lines: component("VEVENT", [
      ...identity(event.id, one.updatedAt, scope.request.host),
      recurrenceId,
      ...times(one),
      ...fieldsOf(one, event.private, scope),
    ]),
  };
}

/** A changed occurrence of a series the member doesn't take part in, as an event of its own. */
function detachedEntry(event: CalendarEvent, one: ChangedOccurrence, scope: FeedScope): FeedEntry {
  return {
    uid: uidOf(one.id, scope.request.host),
    recurrenceId: "",
    zones: zonesOf(one),
    lines: component("VEVENT", [
      ...identity(one.id, one.updatedAt, scope.request.host),
      ...times(one),
      ...fieldsOf(one, event.private, scope),
    ]),
  };
}

function uidOf(id: string, host: string): string {
  return `${id}@${host}`;
}

/** UID, and DTSTAMP and LAST-MODIFIED from the last change, never now, so the body stays the same. */
function identity(id: string, updatedAt: Date, host: string): string[] {
  const stamp = utcDateTimeValue(updatedAt);
  return [
    textProperty("UID", uidOf(id, host)),
    property("DTSTAMP", stamp),
    property("LAST-MODIFIED", stamp),
  ];
}

/** DTSTART and DTEND; an all-day event's DTEND is the day after its last, as RFC 5545 ends it. */
function times(fields: EventFields): string[] {
  const end = fields.allDay ? addDays(fields.endLocal, 1) : fields.endLocal;
  return [timeProperty("DTSTART", fields.startLocal, fields), timeProperty("DTEND", end, fields)];
}

/** A time as DTSTART has it: a DATE all day, else a local time in the event's zone. */
function timeProperty(
  name: string,
  local: string,
  fields: Pick<EventFields, "allDay" | "timeZone">,
): string {
  if (fields.allDay) return property(name, dateValue(local), { VALUE: "DATE" });
  const value = localDateTimeValue(local);
  return fields.timeZone === null
    ? property(name, value)
    : property(name, value, { TZID: fields.timeZone });
}

function zonesOf(fields: Pick<EventFields, "allDay" | "timeZone">): string[] {
  return fields.allDay || fields.timeZone === null ? [] : [fields.timeZone];
}

/** What the phone shows of it: never comments, reminders or who takes part. */
function fieldsOf(fields: EventFields, isPrivate: boolean, scope: FeedScope): string[] {
  const place = scope.placeOf(fields);
  return [
    textProperty("SUMMARY", fields.title),
    ...(fields.description === "" ? [] : [textProperty("DESCRIPTION", fields.description)]),
    ...(place === "" ? [] : [textProperty("LOCATION", place)]),
    textProperty("CATEGORIES", fields.category),
    ...(isPrivate ? [property("CLASS", "PRIVATE")] : []),
  ];
}

/**
 * A member's profile birthday, yearly and all day from their birthday in the year they were born,
 * or the first year from 1970 with its date. Its RRULE is the app's own yearly repeat, so 29
 * February falls on 28 February in other years as it does on the screens. Its title is English,
 * as the feed isn't translated.
 */
function birthdayEntry(birthday: ProfileBirthday, host: string): FeedEntry {
  const start = firstBirthday(birthday);
  const repeat = { unit: "year", interval: 1, ends: { kind: "never" } } as const;
  return {
    uid: uidOf(birthday.id, host),
    recurrenceId: "",
    zones: [],
    lines: component("VEVENT", [
      textProperty("UID", uidOf(birthday.id, host)),
      property("DTSTAMP", PROFILE_BIRTHDAY_STAMP),
      property("DTSTART", dateValue(start), { VALUE: "DATE" }),
      property("DTEND", dateValue(addDays(start, 1)), { VALUE: "DATE" }),
      property("RRULE", toRRule(repeat, { startLocal: start, timeZone: null, allDay: true })),
      textProperty("SUMMARY", `${birthday.displayName}'s birthday`),
      textProperty("CATEGORIES", "birthday"),
    ]),
  };
}

/** The birthday's first date, `YYYY-MM-DD`: in a year that has it, as 29 February needs a leap year. */
function firstBirthday(birthday: ProfileBirthday): string {
  const first = birthday.year ?? UNKNOWN_BIRTH_YEAR;
  const inYear = (year: number): Temporal.PlainDate =>
    Temporal.PlainDate.from(
      { year, month: birthday.month, day: birthday.day },
      { overflow: "constrain" },
    );
  const found = Array.from({ length: LEAP_YEAR_SEARCH }, (_, index) => inYear(first + index)).find(
    (date) => date.day === birthday.day,
  );
  return (found ?? inYear(first)).toString();
}

/** By UID, then the series before its changed occurrences, by original start: the same order each time. */
function byUidThenRecurrence(one: FeedEntry, other: FeedEntry): number {
  return byText(one.uid, other.uid) || byText(one.recurrenceId, other.recurrenceId);
}

/** By code units, the same order in every locale. */
function byText(one: string, other: string): number {
  return one < other ? -1 : one > other ? 1 : 0;
}
