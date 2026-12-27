import { randomUUID } from "node:crypto";
import { taskApprovedEntry, type TaskPointsEntry } from "../domain/task-points.ts";
import { markDone, pointsMemberOf, pointsToAdd, withNextCopy, type Task } from "../domain/task.ts";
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
 * Marks a task done by the member, whatever its steps: a Child's task with points marked done by a
 * Child waits for a Parent's approval, and every Parent is told; any other is done at once, and its
 * points are added in the same transaction (docs/tasks/decisions/0011-approval-and-points-as-built.md).
 * While Rewards is off every task is done at once and adds no points (docs/rewards/spec.md).
 * A recurring task's next copy is made in the same transaction, waiting or not, so approval never
 * makes one. Marking a done or waiting task done changes nothing and tells no one, so a second tap
 * from a slow phone keeps who did it first and makes no second copy.
 */
export class MarkTaskDone {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /** Throws `TaskNotFound` for a task the actor doesn't see, `TaskActionNotAllowed` for one they may not mark done. */
  async execute(actor: Actor, taskId: string): Promise<MarkedDone> {
    const {
      tasks,
      points,
      rewards,
      transactions,
      changes,
      notifications,
      members,
      clock,
      reminders,
    } = this.#writing;
    const { task, nextCopy, entry, changed } = transactions.run(() => {
      const found = visibleTask(tasks, actor, taskId);
      requireAllowed(mayMarkDone(actor, found));
      const at = clock.now();
      const pointsMember = members.find(pointsMemberOf(found, actor.memberId));
      const rewardsOn = rewards.isOn();
      const change = markDone(found, actor, pointsMember?.role, rewardsOn, at);
      if (!change.changed) return { task: found, nextCopy: null, entry: null, changed: false };
      const next = makeNextCopy(this.#writing, change.task, at);
      const done = next === null ? change.task : withNextCopy(change.task, next.id);
      tasks.update(done);
      reminders.syncTask(done);
      const toAdd = pointsToAdd(done, rewardsOn);
      const added: TaskPointsEntry | null =
        toAdd > 0 ? taskApprovedEntry(done, toAdd, actor.memberId, randomUUID(), at) : null;
      if (added !== null) points.add(added);
      changes.taskDone(done);
      if (done.status === "waiting-for-approval") changes.taskWaitingForApproval(done);
      else if (done.approval !== null) changes.taskApproved(done);
      if (next !== null) changes.taskCreated(next);
      if (added !== null) changes.pointsChanged(added.memberId);
      return { task: done, nextCopy: next, entry: added, changed: true };
    });
    if (!changed) return { task, nextCopy };
    if (task.status === "waiting-for-approval") {
      const parentIds = members.parents().map((parent) => parent.memberId);
      await notifications.taskWaitingForApproval(task, actor.memberId, parentIds);
    } else if (entry !== null && task.approval !== null && entry.memberId !== actor.memberId) {
      // A Parent marking a Child's task done approved it, so the Child hears as from approval.
      await notifications.taskApproved(task, entry.memberId);
    }
    return { task, nextCopy };
  }
}
