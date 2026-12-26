import { TaskActionNotAllowed, TaskNotFound } from "../domain/errors.ts";
import type { Task } from "../domain/task.ts";
import { maySee } from "../domain/task-permissions.ts";
import type { TaskRepository } from "../ports/task-repository.ts";
import type { Viewer } from "./actor.ts";

/**
 * The task, if the viewer sees it. Throws `TaskNotFound` for a task of another family and for
 * another member's private task alike, so neither tells that it exists.
 */
export function visibleTask(tasks: TaskRepository, viewer: Viewer, taskId: string): Task {
  const task = tasks.find(viewer.familyId, taskId);
  if (task === undefined || !maySee(viewer, task)) throw new TaskNotFound();
  return task;
}

/** Throws `TaskActionNotAllowed` unless the rule allowed it. */
export function requireAllowed(allowed: boolean): void {
  if (!allowed) throw new TaskActionNotAllowed();
}
