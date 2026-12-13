import { undoDone, type Task } from "../domain/task.ts";
import { mayUndoDone } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * Opens a done task again; the member who marked it done, or a Parent, may. Undoing an open task
 * changes nothing and tells no one, whoever asks, so a second tap from a slow phone isn't refused.
 */
export class UndoTaskDone {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /** Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` for one they may not undo. */
  execute(actor: Actor, taskId: string): Task {
    const { tasks, transactions, changes, clock } = this.#writing;
    const { task, changed } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      if (found.status === "open") return { task: found, changed: false };
      requireAllowed(mayUndoDone(actor, found));
      const change = undoDone(found, clock.now());
      if (change.changed) tasks.update(change.task);
      return change;
    });
    if (changed) changes.taskUndone(task);
    return task;
  }
}
