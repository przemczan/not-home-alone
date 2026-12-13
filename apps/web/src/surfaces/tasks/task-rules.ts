import type { Permission, Role, Task, TaskComment } from "@nothomealone/contracts";

/**
 * Who looks at a task, as the server's rules read them (docs/tasks/spec.md): the member, their
 * role, whether they act as an admin, and their permission on tasks. Private tasks need no rule
 * here: the server shows one to its owner alone.
 */
export interface TaskViewer {
  readonly memberId: string;
  readonly role: Role;
  readonly isAdmin: boolean;
  readonly permission: Exclude<Permission, "none">;
}

type TaskFacts = Pick<Task, "assigneeId" | "ownerId" | "private" | "status" | "doneBy" | "points">;

/** Whether the task is the viewer's own to do: given to them, or to anyone. */
function forViewer(viewer: TaskViewer, task: TaskFacts): boolean {
  return task.assigneeId === null || task.assigneeId === viewer.memberId;
}

/** An open task given to the viewer or to anyone needs view; one given to another needs edit. */
export function mayMarkDone(viewer: TaskViewer, task: TaskFacts): boolean {
  return task.status === "open" && (forViewer(viewer, task) || viewer.permission === "edit");
}

/**
 * A task waiting for approval, or done without points, is opened again by whoever marked it done
 * or by a Parent; a done task whose points were added, by a Parent alone, as the undo takes them
 * back (tasks 0003).
 */
export function mayUndoDone(viewer: TaskViewer, task: TaskFacts): boolean {
  if (task.status === "open") return false;
  if (viewer.role === "parent") return true;
  const pointsAdded = task.status === "done" && task.points > 0;
  return !pointsAdded && task.doneBy === viewer.memberId;
}

/** A Parent approves a task waiting for approval, or sends it back. */
export function mayApprove(viewer: TaskViewer, task: TaskFacts): boolean {
  return task.status === "waiting-for-approval" && viewer.role === "parent";
}

/**
 * A Parent sets a task's points, never on a private task, and only while it is open or waiting:
 * a done task's points are locked. A new task has no status yet.
 */
export function maySetPoints(
  viewer: TaskViewer,
  task: Pick<TaskFacts, "private"> & Partial<Pick<TaskFacts, "status">>,
): boolean {
  return viewer.role === "parent" && !task.private && task.status !== "done";
}

/** A Parent sees every member's points and adds or takes them away by hand; a Child their own. */
export function mayManagePoints(viewer: Pick<TaskViewer, "role">): boolean {
  return viewer.role === "parent";
}

/**
 * A Parent makes, changes, switches off and deletes rewards, and gives or turns down the purchases
 * waiting; every member buys them.
 */
export function mayManageRewards(viewer: Pick<TaskViewer, "role">): boolean {
  return viewer.role === "parent";
}

/** A step of a task given to the viewer needs view; of any other task, anyone's included, edit. */
export function mayTickSteps(viewer: TaskViewer, task: TaskFacts): boolean {
  return task.assigneeId === viewer.memberId || viewer.permission === "edit";
}

/** Changing a task, giving it included, needs edit. */
export function mayEdit(viewer: TaskViewer): boolean {
  return viewer.permission === "edit";
}

/** Only the owner of a private task shares it, and that needs edit. */
export function mayShare(viewer: TaskViewer, task: TaskFacts): boolean {
  return task.private && task.ownerId === viewer.memberId && viewer.permission === "edit";
}

/** Deleting needs edit, and to be the task's owner, a Parent or an admin. */
export function mayDelete(viewer: TaskViewer, task: TaskFacts): boolean {
  return (
    viewer.permission === "edit" &&
    (task.ownerId === viewer.memberId || viewer.role === "parent" || viewer.isAdmin)
  );
}

/** Deleting a comment is for its author, a Parent or an admin; anyone who sees the task comments. */
export function mayDeleteComment(
  viewer: Pick<TaskViewer, "memberId" | "role" | "isAdmin">,
  comment: Pick<TaskComment, "authorId">,
): boolean {
  return comment.authorId === viewer.memberId || viewer.role === "parent" || viewer.isAdmin;
}
