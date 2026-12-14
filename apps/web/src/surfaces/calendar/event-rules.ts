import type { CalendarComment, CalendarEvent, Permission, Role } from "@nothomealone/contracts";

/**
 * Who looks at an event, as the server's rules read them (docs/calendar/spec.md › Who may do
 * what): the member, their role, whether they act as an admin, and their permission on the
 * calendar. Private events need no rule here: the server shows one to its owner alone.
 */
export interface EventViewer {
  readonly memberId: string;
  readonly role: Role;
  readonly isAdmin: boolean;
  readonly permission: Exclude<Permission, "none">;
}

type EventFacts = Pick<CalendarEvent, "ownerId" | "private">;

/** Making and changing an event, choosing who takes part included, needs edit. */
export function mayEdit(viewer: EventViewer): boolean {
  return viewer.permission === "edit";
}

/** Deleting needs edit, and to be the event's owner, a Parent or an admin. */
export function mayDelete(viewer: EventViewer, event: EventFacts): boolean {
  return (
    viewer.permission === "edit" &&
    (event.ownerId === viewer.memberId || viewer.role === "parent" || viewer.isAdmin)
  );
}

/** Only the owner of a private event shares it, and that needs edit. */
export function mayShare(viewer: EventViewer, event: EventFacts): boolean {
  return event.private && event.ownerId === viewer.memberId && viewer.permission === "edit";
}

/** Deleting a comment is for its author, a Parent or an admin; anyone who sees the event comments. */
export function mayDeleteComment(
  viewer: Pick<EventViewer, "memberId" | "role" | "isAdmin">,
  comment: Pick<CalendarComment, "authorId">,
): boolean {
  return comment.authorId === viewer.memberId || viewer.role === "parent" || viewer.isAdmin;
}
