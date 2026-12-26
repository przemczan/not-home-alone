import type { Task } from "../domain/task.ts";
import type { TaskWriting } from "./writing.ts";

/** A task deleted inside a transaction, with the ids of the comments that went with it. */
export interface DeletedTask {
  readonly task: Task;
  readonly commentIds: readonly string[];
}

/**
 * Deletes the task with its checklist, comments and reminders, inside the caller's transaction,
 * reading its comments' ids first so their mentions can be taken back once it commits. Every path
 * that deletes a task starts here.
 */
export function deleteTask(
  writing: Pick<TaskWriting, "tasks" | "comments" | "reminders">,
  task: Task,
): DeletedTask {
  const commentIds = writing.comments.commentIdsOf(task.familyId, task.id);
  writing.tasks.delete(task.familyId, task.id);
  writing.reminders.removeTask(task.id);
  return { task, commentIds };
}

/**
 * Takes back a deleted task's notifications and its comments' mentions, once the transaction that
 * deleted it has committed. Every path that deletes a task ends here; its caller tells open screens.
 */
export function withdrawDeleted(
  writing: Pick<TaskWriting, "notifications">,
  deleted: DeletedTask,
): void {
  writing.notifications.taskDeleted(deleted.task.id);
  for (const commentId of deleted.commentIds) writing.notifications.commentDeleted(commentId);
}
