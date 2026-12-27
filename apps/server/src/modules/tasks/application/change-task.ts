import { randomUUID } from "node:crypto";
import { InvalidRepeat, PointsNeedRewards } from "../domain/errors.ts";
import { newSeries, reruled, sameRepeat, type Repeat } from "../domain/series.ts";
import {
  edit,
  give,
  inSeries,
  outOfSeries,
  type Task,
  type TaskChange,
  type TaskEdit,
} from "../domain/task.ts";
import { mayEdit, mayGive, maySetPoints } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { checkAssignee } from "./assignees.ts";
import { requireAllowed, visibleTask } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/** What a change asks for: the fields to edit, and whom to give the task to when given. */
export interface TaskChangeRequest extends TaskEdit {
  /** A member's id, or null for "anyone"; left out, the task stays given as it is. */
  readonly assigneeId?: string | null | undefined;
  /**
   * How the task repeats from its next copy on, counted from this copy's due date; null ends its
   * series. Left out, it repeats as it did.
   */
  readonly repeat?: Repeat | null | undefined;
}

/**
 * Changes a task's fields, checklist and repeat, and gives it when the assignee changes: the
 * member it is given to is told, and the one it was given to loses that notification. A change of
 * nothing tells no one.
 */
export class ChangeTask {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` without edit or
   * for a Child changing points, `PointsNeedRewards` for changing them to above 0 while Rewards is
   * off, `TaskStateChanged` for a done task's points, `PrivateTaskPoints`
   * for points on a private task, `AssigneeNotAllowed` for an assignee who may not be given it or
   * any other on a private task, `ChecklistStepNotFound` for a step the task lacks, and
   * `DueTimeNeedsDate`, `InvalidTaskText` and `InvalidRepeat` for fields the rules refuse.
   */
  async execute(actor: Actor, taskId: string, request: TaskChangeRequest): Promise<Task> {
    const { tasks, rewards, transactions, changes, notifications, members, clock, reminders } =
      this.#writing;
    const { assigneeId, repeat, ...fields } = request;
    const { before, task, changed } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      requireAllowed(mayEdit(actor, found));
      // Only a Parent changes points; sending the value the task has changes nothing, so is fine.
      // While Rewards is off a task keeps the points it has, and may lose them, but gains none.
      if (fields.points !== undefined && fields.points !== found.points) {
        requireAllowed(maySetPoints(actor));
        if (fields.points > 0 && !rewards.isOn()) throw new PointsNeedRewards();
      }
      const at = clock.now();
      const edited = edit(found, fields, randomUUID, at);
      let given = { task: edited.task, changed: false };
      if (assigneeId !== undefined) {
        requireAllowed(mayGive(actor, found));
        given = give(edited.task, assigneeId, at);
        if (given.changed && assigneeId !== null) checkAssignee(members, assigneeId);
      }
      const repeated = this.#repeated(actor, given.task, repeat, at);
      const anyChange = edited.changed || given.changed || repeated.changed;
      const result = anyChange ? { ...repeated.task, updatedAt: at } : found;
      if (anyChange) {
        tasks.update(result);
        reminders.syncTask(result);
      }
      return { before: found, task: result, changed: anyChange };
    });
    if (!changed) return task;
    changes.taskChanged(task);
    if (task.assigneeId !== before.assigneeId) {
      if (before.assigneeId !== null) {
        notifications.givenTaskTakenBack(task.id, before.assigneeId);
      }
      if (task.assigneeId !== null && task.assigneeId !== actor.memberId) {
        await notifications.taskGiven(task, task.assigneeId, actor.memberId);
      }
    }
    return task;
  }

  /**
   * The task repeating as asked, inside the change's transaction: a new series, its series'
   * rule changed from this copy on, or its series ended. A task kept in a series keeps a due date.
   */
  #repeated(actor: Actor, task: Task, repeat: Repeat | null | undefined, at: Date): TaskChange {
    const { series } = this.#writing;
    if (repeat === undefined || (repeat === null && task.seriesId === null)) {
      if (task.seriesId !== null && task.dueDate === null) {
        throw new InvalidRepeat("A repeating task needs a due date.");
      }
      return { task, changed: false };
    }
    if (repeat === null) {
      if (task.seriesId !== null) series.delete(task.familyId, task.seriesId);
      return { task: outOfSeries(task), changed: true };
    }
    const current = task.seriesId === null ? undefined : series.find(task.familyId, task.seriesId);
    if (current === undefined) {
      const made = newSeries(
        { id: randomUUID(), familyId: task.familyId, ownerId: task.ownerId ?? actor.memberId },
        repeat,
        task.dueDate,
        at,
      );
      series.add(made);
      return { task: inSeries(task, made), changed: true };
    }
    if (sameRepeat(current.repeat, repeat)) {
      if (task.dueDate === null) throw new InvalidRepeat("A repeating task needs a due date.");
      return { task, changed: false };
    }
    const changedSeries = reruled(current, repeat, task.dueDate, at);
    series.update(changedSeries);
    return { task: inSeries(task, changedSeries), changed: true };
  }
}
