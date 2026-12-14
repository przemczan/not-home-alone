import { share, type Task } from "../domain/task.ts";
import { mayShare } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * Shares the owner's private task with everyone who sees tasks. A shared task stays as it is and
 * tells no one; it is never made private again (docs/tasks/decisions/0007-private-tasks.md).
 */
export class ShareTask {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /** Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` unless it is theirs, with edit. */
  execute(actor: Actor, taskId: string): Task {
    const { tasks, transactions, changes, clock, reminders } = this.#writing;
    const { task, changed } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      requireAllowed(mayShare(actor, found));
      const change = share(found, clock.now());
      if (change.changed) {
        tasks.update(change.task);
        reminders.syncTask(change.task);
      }
      return change;
    });
    if (changed) changes.taskShown(task);
    return task;
  }
}
