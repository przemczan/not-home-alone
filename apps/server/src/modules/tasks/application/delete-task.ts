import { mayDelete } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * Deletes a task with its checklist, and takes back its notifications. Its owner, a Parent or an
 * admin may, with edit (docs/tasks/decisions/0008-edit-and-delete.md).
 */
export class DeleteTask {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /** Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` for one they may not delete. */
  execute(actor: Actor, taskId: string): void {
    const { tasks, transactions, changes, notifications } = this.#writing;
    const task = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      requireAllowed(mayDelete(actor, found));
      tasks.delete(actor.familyId, taskId);
      return found;
    });
    changes.taskDeleted(task);
    notifications.taskDeleted(task.id);
  }
}
