import type { Permission, Role, Task } from "@nothomealone/contracts";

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

type TaskFacts = Pick<Task, "assigneeId" | "ownerId" | "private" | "status" | "doneBy">;

/** Whether the task is the viewer's own to do: given to them, or to anyone. */
function forViewer(viewer: TaskViewer, task: TaskFacts): boolean {
  return task.assigneeId === null || task.assigneeId === viewer.memberId;
}

/** An open task given to the viewer or to anyone needs view; one given to another needs edit. */
export function mayMarkDone(viewer: TaskViewer, task: TaskFacts): boolean {
  return task.status === "open" && (forViewer(viewer, task) || viewer.permission === "edit");
}

/** A done task is opened again by whoever marked it done, or by a Parent. */
export function mayUndoDone(viewer: TaskViewer, task: TaskFacts): boolean {
  return task.status === "done" && (task.doneBy === viewer.memberId || viewer.role === "parent");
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
