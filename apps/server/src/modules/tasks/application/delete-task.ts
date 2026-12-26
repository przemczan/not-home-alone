import { mayDelete } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { makeNextCopy } from "./series-copies.ts";
import { announceDeleted, deleteTask } from "./task-deletion.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * What a delete of a recurring task takes: `this` copy alone, or the whole `series`. A task that
 * doesn't repeat is deleted alone either way.
 */
export type DeleteScope = "this" | "series";

/**
 * Deletes a task with its checklist and comments, and takes back its notifications and its
 * comments' mentions. Its owner, a Parent or an admin may, with edit
 * (docs/tasks/decisions/0008-edit-and-delete.md), for either scope.
 * Deleting a series' open copy alone makes the next copy, as if it was skipped, so the chore
 * carries on; deleting the series deletes its open copies and leaves its done ones in Completed,
 * no longer repeating (docs/tasks/decisions/0010-recurring-as-built.md).
 */
export class DeleteTask {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /** Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` for one they may not delete. */
  execute(actor: Actor, taskId: string, scope: DeleteScope = "this"): void {
    const { tasks, series, transactions, changes, clock } = this.#writing;
    const { deleted, created } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      requireAllowed(mayDelete(actor, found));
      if (scope === "series" && found.seriesId !== null) {
        const openCopies = tasks
          .openCopies(actor.familyId, found.seriesId)
          .filter((copy) => copy.id !== found.id);
        const gone = [found, ...openCopies].map((task) => deleteTask(this.#writing, task));
        series.delete(actor.familyId, found.seriesId);
        return { deleted: gone, created: null };
      }
      // The next copy first, as it keeps what the deleted one was added through.
      const next = found.status === "open" ? makeNextCopy(this.#writing, found, clock.now()) : null;
      return { deleted: [deleteTask(this.#writing, found)], created: next };
    });
    for (const task of deleted) announceDeleted(this.#writing, task);
    if (created !== null) changes.taskCreated(created);
  }
}
