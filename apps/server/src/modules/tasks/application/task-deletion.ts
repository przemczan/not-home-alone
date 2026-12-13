import type { Task } from "../domain/task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * Tells open screens a deleted task is gone and takes back its notifications, once the
 * transaction that deleted it has committed. Every path that deletes a task ends here.
 */
export function announceDeleted(
  writing: Pick<TaskWriting, "changes" | "notifications">,
  task: Task,
): void {
  writing.changes.taskDeleted(task);
  writing.notifications.taskDeleted(task.id);
}
