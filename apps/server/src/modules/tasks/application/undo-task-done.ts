import { randomUUID } from "node:crypto";
import { approvalUndoneEntry, type TaskPointsEntry } from "../domain/task-points.ts";
import { undoDone, type Task } from "../domain/task.ts";
import { mayUndoDone } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { removeUnchangedNextCopy, type NextCopyOutcome } from "./series-copies.ts";
import { withdrawDeleted } from "./task-deletion.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/** The task opened again, and what became of the next copy marking it done made. */
export interface UndoneDone {
  readonly task: Task;
  readonly nextCopy: NextCopyOutcome;
}

/**
 * Opens a done or waiting task again (docs/tasks/decisions/0011-approval-and-points-as-built.md):
 * before its points were added, the member who marked it done or a Parent may; after, only a
 * Parent, and an `approval-undone` entry takes them back in the same transaction. What it takes
 * back is what the task's points history shows it added, so a task approved while Rewards was off
 * takes back nothing, and one approved before Rewards went off takes its points back all the same
 * (docs/rewards/spec.md, While Rewards is off). The next copy
 * marking it done made is removed while nobody has changed it, and kept otherwise. Undoing an open
 * task is `TaskStateChanged`: the client shows it as done, so another member undid it first.
 */
export class UndoTaskDone {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `TaskNotFound` for a task the actor doesn't see, `TaskStateChanged` for an open one and
   * `TaskActionNotAllowed` for one they may not undo.
   */
  execute(actor: Actor, taskId: string): UndoneDone {
    const { tasks, points, transactions, changes, clock, reminders } = this.#writing;
    const { task, removal, entry } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      const at = clock.now();
      const change = undoDone(found, at);
      const added = points.addedFor(actor.familyId, found.id);
      requireAllowed(mayUndoDone(actor, found, added));
      const removed = removeUnchangedNextCopy(this.#writing, actor.familyId, found.nextCopyId, at);
      tasks.update(change.task);
      reminders.syncTask(change.task);
      const taken: TaskPointsEntry | null =
        added === 0 ? null : approvalUndoneEntry(found, added, actor.memberId, randomUUID(), at);
      if (taken !== null) points.add(taken);
      return { task: change.task, removal: removed, entry: taken };
    });
    changes.taskUndone(task);
    if (entry !== null) changes.pointsChanged(entry.memberId);
    if (removal.removed !== null) {
      changes.taskDeleted(removal.removed.task);
      withdrawDeleted(this.#writing, removal.removed);
    }
    return { task, nextCopy: removal.outcome };
  }
}
