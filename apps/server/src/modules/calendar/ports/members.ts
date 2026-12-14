import type { BirthdayDate } from "../domain/birthdays.ts";
import type { CalendarActor, CalendarPermission } from "../domain/event-permissions.ts";

/** A member of the family as the calendar sees them: never a removed one. */
export interface Member {
  readonly memberId: string;
  readonly displayName: string;
  readonly role: "parent" | "child";
  /**
   * Whether a Parent or an admin disabled them: their feed link answers as an unknown one meanwhile,
   * though it isn't ended (docs/calendar/decisions/0013-ical-feed-as-built.md).
   */
  readonly disabled: boolean;
  /** Their profile birthday, which the calendar shows by itself. */
  readonly birthday: BirthdayDate | null;
}

/** A member taking part in an event, by name, a removed one too. */
export interface NamedMember {
  readonly memberId: string;
  readonly displayName: string;
  /** Whether the member was removed from the family. */
  readonly removed: boolean;
}

/** The family's members and their permission on the calendar, which taking part needs. */
export interface Members {
  /** The member, or undefined for a removed or unknown one. */
  find(memberId: string): Member | undefined;
  /** Every member who isn't removed, in no particular order. */
  list(): readonly Member[];
  /** The member's permission on the calendar now. */
  permissionOf(member: Omit<CalendarActor, "permission">): CalendarPermission;
  /**
   * The family's members with these ids, removed ones too, by id; an id of no member of the
   * family is left out.
   */
  namesOf(familyId: string, memberIds: readonly string[]): ReadonlyMap<string, NamedMember>;
}
