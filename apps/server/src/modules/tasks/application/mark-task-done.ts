import { markDone, type Task } from "../domain/task.ts";
import { mayMarkDone } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * Marks a task done by the member, whatever its steps. Marking a done task done changes nothing and
 * tells no one, so a second tap from a slow phone keeps who did it first.
 */
export class MarkTaskDone {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /** Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` for one they may not mark done. */
  execute(actor: Actor, taskId: string): Task {
    const { tasks, transactions, changes, clock } = this.#writing;
    const { task, changed } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      requireAllowed(mayMarkDone(actor, found));
      const change = markDone(found, actor.memberId, clock.now());
      if (change.changed) tasks.update(change.task);
      return change;
    });
    if (changed) changes.taskDone(task);
    return task;
  }
}
