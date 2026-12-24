import type { OutsideCalendar } from "@nothomealone/contracts";
import type { EventViewer } from "./event-rules.ts";

/**
 * Who may do what with an outside calendar, as the server rules it (docs/calendar/spec.md ›
 * Outside calendars). A private one needs no rule of its own for others: the server shows it to
 * its owner alone.
 */
type OutsideCalendarFacts = Pick<OutsideCalendar, "owner" | "private">;

function owns(viewer: EventViewer, calendar: OutsideCalendarFacts): boolean {
  return calendar.owner.memberId === viewer.memberId;
}

function isParentOrAdmin(viewer: EventViewer): boolean {
  return viewer.role === "parent" || viewer.isAdmin;
}

/** Adding one, and refreshing or editing one the member sees, needs edit. */
export function mayManageOutsideCalendars(viewer: EventViewer): boolean {
  return viewer.permission === "edit";
}

/** A new link is its owner's to give, or a Parent's or an admin's once the owner has left. */
export function mayReplaceLink(viewer: EventViewer, calendar: OutsideCalendarFacts): boolean {
  return (
    viewer.permission === "edit" &&
    (owns(viewer, calendar) || (calendar.owner.removed && isParentOrAdmin(viewer)))
  );
}

/** Removing is for its owner, a Parent or an admin. */
export function mayRemove(viewer: EventViewer, calendar: OutsideCalendarFacts): boolean {
  return viewer.permission === "edit" && (owns(viewer, calendar) || isParentOrAdmin(viewer));
}

/** Only its owner shares a private one. */
export function mayShareOutsideCalendar(
  viewer: EventViewer,
  calendar: OutsideCalendarFacts,
): boolean {
  return viewer.permission === "edit" && calendar.private && owns(viewer, calendar);
}
