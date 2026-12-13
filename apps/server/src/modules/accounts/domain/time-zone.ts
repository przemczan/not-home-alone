import type { Member } from "./member.ts";

/**
 * The time zone a member's own times are in, such as their quiet hours and reminders
 * (docs/accounts-and-access/decisions/0025-member-time-zone.md): the one they picked, or the
 * family's while they picked none, read at each call so a change to the family's reaches them.
 */
export function memberTimeZone(member: Pick<Member, "timeZone">, familyTimeZone: string): string {
  return member.timeZone ?? familyTimeZone;
}
