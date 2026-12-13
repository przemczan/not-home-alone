import { undoDone, type Task } from "../domain/task.ts";
import { mayUndoDone } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { removeUnchangedNextCopy, type NextCopyOutcome } from "./series-copies.ts";
import { announceDeleted } from "./task-deletion.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/** The task opened again, and what became of the next copy marking it done made. */
export interface UndoneDone {
  readonly task: Task;
  readonly nextCopy: NextCopyOutcome;
}

/**
 * Opens a done task again; the member who marked it done, or a Parent, may. The next copy marking
 * it done made is removed while nobody has changed it, and kept otherwise. Undoing an open task
 * changes nothing and tells no one, whoever asks, so a second tap from a slow phone isn't refused.
 */
export class UndoTaskDone {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /** Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` for one they may not undo. */
  execute(actor: Actor, taskId: string): UndoneDone {
    const { tasks, transactions, changes, clock } = this.#writing;
    const { task, removal, changed } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      if (found.status === "open") {
        return {
          task: found,
          removal: { outcome: "none", removed: null } as const,
          changed: false,
        };
      }
      requireAllowed(mayUndoDone(actor, found));
      const at = clock.now();
      const change = undoDone(found, at);
      const removed = removeUnchangedNextCopy(this.#writing, actor.familyId, found.nextCopyId, at);
      tasks.update(change.task);
      return { task: change.task, removal: removed, changed: true };
    });
    if (changed) changes.taskUndone(task);
    if (removal.removed !== null) announceDeleted(this.#writing, removal.removed);
    return { task, nextCopy: removal.outcome };
  }
}
