import {
  birthdayDatesIn,
  profileBirthdaySeries,
  turnsOn,
  type DateRange,
} from "../domain/birthdays.ts";
import { addDays, dateOf, instantOf } from "../domain/event-time.ts";
import { expandOccurrences } from "../domain/recurrence.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { Member, Members } from "../ports/members.ts";
import type { TimeZones } from "../ports/time-zones.ts";
import type { Actor } from "./actor.ts";
import { checkedRange } from "./occurrence-range.ts";

/** A member's profile birthday on one date, worked out from their profile. */
export interface ProfileBirthdayItem {
  readonly kind: "birthday";
  readonly source: "profile";
  /** `birthday-<memberId>` (domain/birthdays.ts). */
  readonly id: string;
  readonly memberId: string;
  readonly displayName: string;
  readonly date: string;
  /** The age turned that day, when the profile has the year. */
  readonly turns: number | null;
}

/** An occurrence of a hand-made Birthday event. */
export interface EventBirthdayItem {
  readonly source: "event";
  readonly eventId: string;
  /** The occurrence's key; null for an event that doesn't repeat. */
  readonly key: string | null;
  readonly title: string;
  /** The day it falls on, its first for one that lasts days. */
  readonly date: string;
  readonly turns: number | null;
}

export type BirthdayItem = ProfileBirthdayItem | EventBirthdayItem;

/** What the birthdays are read from, each through the caller's transaction. */
export interface BirthdaySources {
  readonly events: Pick<EventRepository, "inRange">;
  readonly members: Pick<Members, "list">;
  readonly timeZones: TimeZones;
}

/** Whose birthdays: the family's, as the member `viewer` sees them. */
export interface BirthdayViewer {
  readonly familyId: string;
  readonly viewer: string;
}

/**
 * The birthdays on the days `from` to `to` the viewer sees, by date, then name: every member's
 * profile birthday, and the occurrences of the Birthday events they may see. The feed and the
 * reminders read them the same way (docs/calendar/decisions/0010-birthdays-as-built.md).
 */
export function listBirthdays(
  sources: BirthdaySources,
  who: BirthdayViewer,
  range: DateRange,
): BirthdayItem[] {
  return [
    ...profileBirthdayItems(sources.members.list(), range),
    ...eventBirthdayItems(sources, who, range),
  ].toSorted(byDateThenName);
}

/** The profile birthdays of the members on the days of the range. */
export function profileBirthdayItems(
  members: readonly Member[],
  range: DateRange,
): ProfileBirthdayItem[] {
  return profileBirthdaySeries(members).flatMap((birthday) =>
    birthdayDatesIn(birthday, range).map((date): ProfileBirthdayItem => ({
      kind: "birthday",
      source: "profile",
      id: birthday.id,
      memberId: birthday.memberId,
      displayName: birthday.displayName,
      date,
      turns: turnsOn(birthday.year, date),
    })),
  );
}

function eventBirthdayItems(
  sources: BirthdaySources,
  who: BirthdayViewer,
  range: DateRange,
): EventBirthdayItem[] {
  const timeZone = sources.timeZones.family();
  const moments = {
    from: instantOf(range.from, timeZone),
    to: instantOf(addDays(range.to, 1), timeZone),
    timeZone,
  };
  return sources.events
    .inRange(who.familyId, who.viewer, moments)
    .flatMap((series) => expandOccurrences(series, moments))
    .filter((occurrence) => occurrence.category === "birthday")
    .map((occurrence): EventBirthdayItem => ({
      source: "event",
      eventId: occurrence.eventId,
      key: occurrence.key,
      title: occurrence.title,
      date: dateOf(occurrence.startLocal),
      turns: turnsOn(occurrence.birthYear, dateOf(occurrence.startLocal)),
    }))
    .filter((item) => item.date >= range.from && item.date <= range.to);
}

function nameOf(item: BirthdayItem): string {
  return item.source === "profile" ? item.displayName : item.title;
}

function byDateThenName(one: BirthdayItem, other: BirthdayItem): number {
  return one.date < other.date
    ? -1
    : one.date > other.date
      ? 1
      : nameOf(one).localeCompare(nameOf(other));
}

/** Upcoming birthdays: the birthdays the actor sees on a range of at most the most days. */
export class ListUpcomingBirthdays {
  readonly #sources: BirthdaySources;
  readonly #maxDays: number;

  constructor(sources: BirthdaySources, maxDays: number) {
    this.#sources = sources;
    this.#maxDays = maxDays;
  }

  /** Throws `InvalidOccurrenceRange` for a range that ends before it starts, or is too long. */
  execute(actor: Actor, range: DateRange): BirthdayItem[] {
    checkedRange(range, this.#maxDays);
    return listBirthdays(
      this.#sources,
      { familyId: actor.familyId, viewer: actor.memberId },
      range,
    );
  }
}
