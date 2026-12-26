import {
  commentAddedEvent,
  commentDeletedEvent,
  pointsChangedEvent,
  taskApprovedEvent,
  taskChangedEvent,
  taskCreatedEvent,
  taskDeletedEvent,
  taskDoneEvent,
  taskSentBackEvent,
  taskShownEvent,
  taskStatusChangedEvent,
  taskUndoneEvent,
  taskWaitingForApprovalEvent,
  type LiveEventPayload,
  type TasksLiveEvent,
} from "@nothomealone/contracts";
import type { LiveEvents, PublishOptions } from "../../../../platform/live-updates/live-events.ts";
import type { Members } from "../../ports/members.ts";
import type { ChangedTask, TaskChanges } from "../../ports/task-changes.ts";

/** Everyone with view on the module, who all see a shared task. */
const everyoneWithView: PublishOptions = { audience: { kind: "module" } };

/**
 * The events tasks publishes: its own, and rewards' `points-changed` when approving or undoing a
 * task changes a member's points. The stream reads an event's module from its type, so that one is
 * gated by Rewards' switch and permission, not tasks'.
 */
type TaskLiveEvent = TasksLiveEvent | LiveEventPayload<typeof pointsChangedEvent>;

/**
 * Sends the module's changes to open screens as its live events: a private task's, and its
 * comments', to its owner alone, and a member's points to them and every Parent, who alone see them.
 */
export class LiveTaskChanges implements TaskChanges {
  readonly #events: LiveEvents<TaskLiveEvent>;
  readonly #members: Pick<Members, "parents">;

  constructor(events: LiveEvents<TaskLiveEvent>, members: Pick<Members, "parents">) {
    this.#events = events;
    this.#members = members;
  }

  taskCreated(task: ChangedTask): void {
    this.#events.publish({ type: taskCreatedEvent.type, taskId: task.id }, audienceOf(task));
  }

  taskChanged(task: ChangedTask): void {
    this.#events.publish({ type: taskChangedEvent.type, taskId: task.id }, audienceOf(task));
  }

  taskDone(task: ChangedTask): void {
    this.#events.publish({ type: taskDoneEvent.type, taskId: task.id }, audienceOf(task));
  }

  taskUndone(task: ChangedTask): void {
    this.#events.publish({ type: taskUndoneEvent.type, taskId: task.id }, audienceOf(task));
  }

  taskDeleted(task: ChangedTask): void {
    this.#events.publish({ type: taskDeletedEvent.type, taskId: task.id }, audienceOf(task));
  }

  taskShown(task: ChangedTask): void {
    this.#events.publish({ type: taskShownEvent.type, taskId: task.id }, everyoneWithView);
  }

  taskStatusChanged(task: ChangedTask): void {
    this.#events.publish({ type: taskStatusChangedEvent.type, taskId: task.id }, audienceOf(task));
  }

  taskWaitingForApproval(task: ChangedTask): void {
    this.#events.publish(
      { type: taskWaitingForApprovalEvent.type, taskId: task.id },
      audienceOf(task),
    );
  }

  taskApproved(task: ChangedTask): void {
    this.#events.publish({ type: taskApprovedEvent.type, taskId: task.id }, audienceOf(task));
  }

  taskSentBack(task: ChangedTask): void {
    this.#events.publish({ type: taskSentBackEvent.type, taskId: task.id }, audienceOf(task));
  }

  /** Rewards' audience for it: the member and every Parent, each once. */
  pointsChanged(memberId: string): void {
    const parentIds = this.#members.parents().map((parent) => parent.memberId);
    this.#events.publish(
      { type: pointsChangedEvent.type, memberId },
      { audience: { kind: "members", memberIds: [...new Set([memberId, ...parentIds])] } },
    );
  }

  commentAdded(task: ChangedTask, commentId: string): void {
    this.#events.publish(
      { type: commentAddedEvent.type, taskId: task.id, commentId },
      audienceOf(task),
    );
  }

  commentDeleted(task: ChangedTask, commentId: string): void {
    this.#events.publish(
      { type: commentDeletedEvent.type, taskId: task.id, commentId },
      audienceOf(task),
    );
  }
}

/** Only its owner sees a private task, so only they hear of it; a shared task reaches everyone. */
function audienceOf(task: ChangedTask): PublishOptions {
  if (!task.private) return everyoneWithView;
  return {
    audience: { kind: "members", memberIds: task.ownerId === null ? [] : [task.ownerId] },
  };
}
