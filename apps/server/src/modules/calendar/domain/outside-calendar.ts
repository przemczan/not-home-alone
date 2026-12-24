import { hasEdit, maySee, type CalendarActor, type EventAccess } from "./event-permissions.ts";

/** The colours an outside calendar can have, which are the members'. */
export type OutsideCalendarColour =
  "red" | "orange" | "yellow" | "green" | "teal" | "blue" | "violet" | "pink";

/** Why an outside calendar's last refresh failed. */
export type OutsideCalendarError =
  | "address-not-allowed"
  | "unreachable"
  | "timed-out"
  | "too-many-redirects"
  | "access-denied"
  | "not-found"
  | "unexpected-answer"
  | "file-too-large"
  | "not-a-calendar"
  | "too-many-events"
  | "too-many-occurrences"
  | "reading-timed-out"
  | "reading-failed"
  | "link-unreadable";

/**
 * Another service's calendar, shown by its iCal link
 * (docs/calendar/decisions/0014-outside-calendars.md).
 */
export interface OutsideCalendar {
  readonly id: string;
  readonly familyId: string;
  /** The member who added it, still so once they left the family. */
  readonly ownerId: string;
  readonly private: boolean;
  readonly name: string;
  readonly colour: OutsideCalendarColour;
  /** The link, sealed for the calendar's id. */
  readonly sealedLink: Buffer;
  /** What the last good fetch answered, to ask only whether the file changed since. */
  readonly etag: string | null;
  readonly lastModified: string | null;
  /** When a refresh last started, whatever came of it. */
  readonly lastAttemptAt: Date | null;
  /** When a refresh last succeeded, the file changed or not. */
  readonly lastUpdatedAt: Date | null;
  /** When its occurrences were last worked out, and the family's zone they were worked out in. */
  readonly lastExpandedAt: Date | null;
  readonly expandedTimeZone: string | null;
  /** Null when the last refresh succeeded or none has ended yet. */
  readonly lastError: OutsideCalendarError | null;
  /** How many events of the file couldn't be read. */
  readonly skippedEvents: number;
  readonly createdAt: Date;
}

/**
 * Giving a new link needs edit and is the owner's alone, so nobody else redirects what they added;
 * a Parent's or an admin's once the owner has left the family. Seeing, changing, sharing and
 * removing an outside calendar follow an event's own rules.
 */
export function mayReplaceLink(
  actor: CalendarActor,
  calendar: EventAccess,
  ownerHasLeft: boolean,
): boolean {
  if (!maySee(actor, calendar) || !hasEdit(actor)) return false;
  if (calendar.ownerId === actor.memberId) return true;
  return ownerHasLeft && (actor.role === "parent" || actor.isAdmin);
}
