import { InvalidMemberDetails } from "./errors.ts";
import { mayManage, type ManagedMember, type MemberManager } from "./member.ts";

/**
 * docs/design-system/decisions/0007-member-colours.md: eight colours, in the order a new member
 * gets the first one no member of the family uses.
 */
export const memberColours = [
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "violet",
  "pink",
] as const;
export type MemberColour = (typeof memberColours)[number];
/**
 * A colour the member picked themselves (0007): `#rrggbb`, in lowercase. It sits beside their
 * one of the eight and shows instead of it, so an app that knows only the eight still has one.
 */
export type CustomMemberColour = `#${string}`;

/**
 * The colour a new member gets: the first one no member of the family uses. Past eight members
 * colours repeat in the same order, so the least used one earliest in the order comes next.
 */
export function nextColour(existing: readonly MemberColour[]): MemberColour {
  const uses = new Map<MemberColour, number>(memberColours.map((colour) => [colour, 0]));
  for (const colour of existing) uses.set(colour, (uses.get(colour) ?? 0) + 1);
  const fewest = Math.min(...uses.values());
  return memberColours.find((colour) => uses.get(colour) === fewest) ?? memberColours[0];
}

/** A birthday: a day and month, with the year when the member wants their age shown. */
export interface Birthday {
  readonly day: number;
  readonly month: number;
  readonly year?: number | undefined;
}

export const BIRTHDAY_YEAR_MIN = 1900;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** February has 29 days when the year is unknown, since 29 February is a birthday too. */
function daysInMonth(month: number, year: number | undefined): number {
  if (month === 2) return year === undefined || isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/**
 * docs/accounts-and-access/decisions/0020-profile-birthday.md: a day that exists in its month, and
 * in its year when one is given, which is never after `today`.
 */
export function validBirthday(birthday: Birthday, today: Date): boolean {
  const { day, month, year } = birthday;
  if (!Number.isInteger(day) || !Number.isInteger(month)) return false;
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(month, year)) return false;
  if (year === undefined) return true;
  if (!Number.isInteger(year) || year < BIRTHDAY_YEAR_MIN) return false;
  const birth = Date.UTC(year, month - 1, day);
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return birth <= todayUtc;
}

/** The birthday as stored, or `InvalidMemberDetails` for an impossible date. */
export function checkedBirthday(birthday: Birthday, today: Date): Birthday {
  if (!validBirthday(birthday, today)) {
    throw new InvalidMemberDetails("The birthday isn't a date that exists, or is in the future.");
  }
  return birthday.year === undefined
    ? { day: birthday.day, month: birthday.month }
    : { day: birthday.day, month: birthday.month, year: birthday.year };
}

/** An email as stored: trimmed and in lowercase, so the same address is never stored twice. */
export function normalizeEmail(input: string): string {
  return input.trim().toLowerCase();
}

/**
 * docs/accounts-and-access/decisions/0013-profile-and-avatar.md and 0012-parent-manages-child.md:
 * a member edits their own profile, and whoever manages them (a Parent a Child, an admin anyone)
 * edits its display name, username, colour, birthday and avatar.
 */
export function mayManageProfile(actor: MemberManager, target: ManagedMember): boolean {
  return actor.memberId === target.id || mayManage(actor, target);
}
