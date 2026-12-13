import { markDone, withNextCopy, type Task } from "../domain/task.ts";
import { mayMarkDone } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { makeNextCopy } from "./series-copies.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/** The task marked done, and the next copy of its series that made, if any. */
export interface MarkedDone {
  readonly task: Task;
  readonly nextCopy: Task | null;
}

/**
 * Marks a task done by the member, whatever its steps. A recurring task's next copy is made in the
 * same transaction. Marking a done task done changes nothing and tells no one, so a second tap
 * from a slow phone keeps who did it first and makes no second copy.
 */
export class MarkTaskDone {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /** Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` for one they may not mark done. */
  execute(actor: Actor, taskId: string): MarkedDone {
    const { tasks, transactions, changes, clock } = this.#writing;
    const { task, nextCopy, changed } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      requireAllowed(mayMarkDone(actor, found));
      const at = clock.now();
      const change = markDone(found, actor.memberId, at);
      if (!change.changed) return { task: found, nextCopy: null, changed: false };
      const next = makeNextCopy(this.#writing, change.task, at);
      const done = next === null ? change.task : withNextCopy(change.task, next.id);
      tasks.update(done);
      return { task: done, nextCopy: next, changed: true };
    });
    if (changed) changes.taskDone(task);
    if (nextCopy !== null) changes.taskCreated(nextCopy);
    return { task, nextCopy };
  }
}
