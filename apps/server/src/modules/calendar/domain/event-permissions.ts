/** A member's permission on the calendar (docs/modules/decisions/0010-permissions-and-role-defaults.md). */
export type CalendarPermission = "none" | "view" | "edit";

/** Who reads events: a member, or null for an integration session, which is nobody's owner. */
export interface CalendarViewer {
  readonly memberId: string | null;
}

/** The member who reads or changes events, as the rules below need them. */
export interface CalendarActor {
  readonly memberId: string;
  readonly role: "parent" | "child";
  readonly isAdmin: boolean;
  /** Their permission on the calendar now: the one set for them, otherwise their role's default. */
  readonly permission: CalendarPermission;
}

/** What the rules read of an event: whose it is and whether it is private. */
export interface EventAccess {
  readonly ownerId: string;
  readonly private: boolean;
}

// docs/calendar/spec.md, Who may do what, and docs/calendar/decisions/0006-edit-and-delete.md. The
// module route gate already holds each route to its contract's access; these add each event's own
// rules, and the iCal feed and notifications see events through maySee alone.

/**
 * Whether the member sees the event at all: a shared event, or their own private one. Anyone else,
 * a Parent or an admin included, never does; an integration session sees shared events only.
 */
export function maySee(viewer: CalendarViewer, event: EventAccess): boolean {
  return !event.private || (viewer.memberId !== null && event.ownerId === viewer.memberId);
}

/** Making an event needs edit. */
export function mayMake(actor: CalendarActor): boolean {
  return hasEdit(actor);
}

/** Editing or moving an event, any scope, and choosing who takes part need edit. */
export function mayEdit(actor: CalendarActor, event: EventAccess): boolean {
  return maySee(actor, event) && hasEdit(actor);
}

/** Only the owner shares their private event, with edit. */
export function mayShare(actor: CalendarActor, event: EventAccess): boolean {
  return event.ownerId === actor.memberId && hasEdit(actor);
}

/** Deleting an event needs edit, and is for its owner, a Parent or an admin. */
export function mayDelete(actor: CalendarActor, event: EventAccess): boolean {
  return (
    maySee(actor, event) &&
    hasEdit(actor) &&
    (event.ownerId === actor.memberId || actor.role === "parent" || actor.isAdmin)
  );
}

/** Only a member with view or edit on the calendar takes part in an event. */
export function mayTakePart(permission: CalendarPermission): boolean {
  return permission !== "none";
}

/** Commenting needs view, on an event the member sees. */
export function mayComment(actor: CalendarActor, event: EventAccess): boolean {
  return maySee(actor, event) && hasView(actor);
}

/** Setting one's own reminders needs view, on an event the member sees. */
export function maySetOwnReminders(actor: CalendarActor, event: EventAccess): boolean {
  return maySee(actor, event) && hasView(actor);
}

function hasView(actor: CalendarActor): boolean {
  return actor.permission !== "none";
}

export function hasEdit(actor: CalendarActor): boolean {
  return actor.permission === "edit";
}
