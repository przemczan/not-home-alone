import { pointsAdded, type Task } from "./task.ts";

/** A member's permission on tasks (docs/modules/decisions/0010-permissions-and-role-defaults.md). */
export type TaskPermission = "none" | "view" | "edit";

/** The member who reads or changes tasks, as the rules below need them. */
export interface TaskActor {
  readonly memberId: string;
  readonly role: "parent" | "child";
  readonly isAdmin: boolean;
  /** Their permission on tasks now: the one set for them, otherwise their role's default. */
  readonly permission: TaskPermission;
}

// docs/tasks/spec.md, Who may do what, and docs/tasks/decisions/0008-edit-and-delete.md. The module
// route gate already holds each route to its contract's access; these add each task's own rules.

/**
 * Whether the member sees the task at all: a shared task, or their own private one. Anyone else,
 * a Parent or an admin included, never does (docs/tasks/decisions/0007-private-tasks.md).
 */
export function maySee(actor: TaskActor, task: Task): boolean {
  return !task.private || task.ownerId === actor.memberId;
}

/** Making a task needs edit. */
export function mayMake(actor: TaskActor): boolean {
  return hasEdit(actor);
}

/** Editing a task's fields or checklist needs edit. */
export function mayEdit(actor: TaskActor, task: Task): boolean {
  return maySee(actor, task) && hasEdit(actor);
}

/** Giving a task, to a member or to "anyone", needs edit (docs/tasks/decisions/0005-giving-tasks.md). */
export function mayGive(actor: TaskActor, task: Task): boolean {
  return maySee(actor, task) && hasEdit(actor);
}

/** Only the owner shares their private task, with edit. */
export function mayShare(actor: TaskActor, task: Task): boolean {
  return task.ownerId === actor.memberId && hasEdit(actor);
}

/**
 * The member a task is given to, or anyone for an "anyone" task, marks it done with view; marking
 * done a task given to another member needs edit.
 */
export function mayMarkDone(actor: TaskActor, task: Task): boolean {
  if (!maySee(actor, task)) return false;
  if (task.assigneeId === null || task.assigneeId === actor.memberId) return hasView(actor);
  return hasEdit(actor);
}

/**
 * Undoing done, with view: a waiting task, or a done one with 0 points, by the member who marked it
 * done or a Parent; a done task whose points were added only by a Parent, as undoing it takes the
 * points back (docs/tasks/decisions/0011-approval-and-points-as-built.md).
 */
export function mayUndoDone(actor: TaskActor, task: Task): boolean {
  if (!maySee(actor, task) || !hasView(actor)) return false;
  if (isParent(actor)) return true;
  return !pointsAdded(task) && task.done?.by === actor.memberId;
}

/** Approving a task waiting for approval is a Parent's, with view (accounts 0018). */
export function mayApprove(actor: TaskActor, task: Task): boolean {
  return maySee(actor, task) && hasView(actor) && isParent(actor);
}

/** Sending a task waiting for approval back is a Parent's, with view, as approving it is. */
export function maySendBack(actor: TaskActor, task: Task): boolean {
  return mayApprove(actor, task);
}

/**
 * Setting a task's points, on making it or editing it, is a Parent's (accounts 0018); making and
 * editing need edit already.
 */
export function maySetPoints(actor: TaskActor): boolean {
  return hasEdit(actor) && isParent(actor);
}

/** Adding or taking away a member's points by hand is a Parent's, with view (accounts 0018). */
export function mayAdjustPoints(actor: TaskActor): boolean {
  return hasView(actor) && isParent(actor);
}

/** A member sees their own points total and history; a Parent sees every member's. */
export function mayReadPointsOf(actor: TaskActor, memberId: string): boolean {
  return hasView(actor) && (memberId === actor.memberId || isParent(actor));
}

/**
 * Making, editing, switching off and on, and deleting rewards is a Parent's, with view
 * (accounts 0018); so is seeing a switched-off reward.
 */
export function mayManageRewards(actor: TaskActor): boolean {
  return hasView(actor) && isParent(actor);
}

/** Any member with view buys a reward (docs/tasks/decisions/0004-rewards.md). */
export function mayBuyReward(actor: TaskActor): boolean {
  return hasView(actor);
}

/** Marking a purchase given or turning it down is a Parent's, with view (accounts 0018). */
export function mayDecidePurchase(actor: TaskActor): boolean {
  return hasView(actor) && isParent(actor);
}

/** A member sees their own purchases; a Parent sees every member's. */
export function mayReadPurchaseOf(actor: TaskActor, buyerId: string): boolean {
  return hasView(actor) && (buyerId === actor.memberId || isParent(actor));
}

/**
 * The member a task is given to ticks its checklist with view; any other task's, an "anyone" task's
 * included, needs edit.
 */
export function mayTickSteps(actor: TaskActor, task: Task): boolean {
  if (!maySee(actor, task)) return false;
  if (task.assigneeId === actor.memberId) return hasView(actor);
  return hasEdit(actor);
}

/** Deleting a task needs edit, and is for its owner, a Parent or an admin. */
export function mayDelete(actor: TaskActor, task: Task): boolean {
  return (
    maySee(actor, task) &&
    hasEdit(actor) &&
    (task.ownerId === actor.memberId || actor.role === "parent" || actor.isAdmin)
  );
}

function isParent(actor: TaskActor): boolean {
  return actor.role === "parent";
}

function hasView(actor: TaskActor): boolean {
  return actor.permission !== "none";
}

function hasEdit(actor: TaskActor): boolean {
  return actor.permission === "edit";
}
