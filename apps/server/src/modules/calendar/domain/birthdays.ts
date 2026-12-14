import { Temporal } from "temporal-polyfill";

// docs/calendar/decisions/0010-birthdays-as-built.md: a member's profile birthday is an item the
// calendar works out from the profile when it reads, never a stored event. Birthdays are dates, the
// same in every time zone.

/** A birthday's day and month, with the year when it is known. */
export interface BirthdayDate {
  readonly day: number;
  readonly month: number;
  readonly year?: number | undefined;
}

/** A member as their profile birthday needs them. */
export interface BirthdayMember {
  readonly memberId: string;
  readonly displayName: string;
  readonly birthday: BirthdayDate | null;
}

/** A member's profile birthday, as the feed and reminders take it: yearly, all day. */
export interface ProfileBirthday {
  /** Stable for the member, `birthday-<memberId>`: the feed's UID and the reminders' item id. */
  readonly id: string;
  readonly memberId: string;
  readonly displayName: string;
  readonly day: number;
  readonly month: number;
  readonly year: number | null;
}

/** Days `from` to `to`, each `YYYY-MM-DD`, both included. */
export interface DateRange {
  readonly from: string;
  readonly to: string;
}

const PROFILE_BIRTHDAY_PREFIX = "birthday-";

/** The id of the member's profile birthday. */
export function profileBirthdayId(memberId: string): string {
  return `${PROFILE_BIRTHDAY_PREFIX}${memberId}`;
}

/** The member whose profile birthday the id is, or undefined for an id that isn't one. */
export function parseProfileBirthdayId(id: string): string | undefined {
  if (!id.startsWith(PROFILE_BIRTHDAY_PREFIX)) return undefined;
  const memberId = id.slice(PROFILE_BIRTHDAY_PREFIX.length);
  return memberId === "" ? undefined : memberId;
}

/** The profile birthdays of the members who have one. */
export function profileBirthdaySeries(members: readonly BirthdayMember[]): ProfileBirthday[] {
  return members.flatMap((member) =>
    member.birthday === null
      ? []
      : [
          {
            id: profileBirthdayId(member.memberId),
            memberId: member.memberId,
            displayName: member.displayName,
            day: member.birthday.day,
            month: member.birthday.month,
            year: member.birthday.year ?? null,
          },
        ],
  );
}

/**
 * The dates the birthday falls on in the range, in order. 29 February falls on 28 February in a
 * year without it, as the yearly repeat does (docs/calendar/decisions/0008-events-core-as-built.md).
 */
export function birthdayDatesIn(
  birthday: Pick<BirthdayDate, "day" | "month">,
  range: DateRange,
): string[] {
  const from = Temporal.PlainDate.from(range.from);
  const to = Temporal.PlainDate.from(range.to);
  const dates: string[] = [];
  for (let year = from.year; year <= to.year; year += 1) {
    const date = Temporal.PlainDate.from(
      { year, month: birthday.month, day: birthday.day },
      { overflow: "constrain" },
    );
    if (Temporal.PlainDate.compare(date, from) >= 0 && Temporal.PlainDate.compare(date, to) <= 0) {
      dates.push(date.toString());
    }
  }
  return dates;
}

/**
 * The age turned on the date, `YYYY-MM-DD`, by someone born in the year; null without a year, or
 * when it would be under 1.
 */
export function turnsOn(birthYear: number | null | undefined, date: string): number | null {
  if (birthYear === null || birthYear === undefined) return null;
  const turns = Temporal.PlainDate.from(date).year - birthYear;
  return turns < 1 ? null : turns;
}
