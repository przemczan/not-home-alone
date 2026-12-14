import { defineLiveEvent, type LiveEventPayload } from "../live-updates/events.ts";
import { z } from "zod";
import { commentIdSchema, purchaseIdSchema, rewardIdSchema, taskIdSchema } from "./routes.ts";

/** A task was made. */
export const taskCreatedEvent = defineLiveEvent("tasks.task-created", { taskId: taskIdSchema });

/** A task's fields or checklist changed, or it was given to someone; a change of nothing sends none. */
export const taskChangedEvent = defineLiveEvent("tasks.task-changed", { taskId: taskIdSchema });

/** A task was marked done; marking a done task done sends none. */
export const taskDoneEvent = defineLiveEvent("tasks.task-done", { taskId: taskIdSchema });

/** A done task was opened again; undoing an open task sends none. */
export const taskUndoneEvent = defineLiveEvent("tasks.task-undone", { taskId: taskIdSchema });

/** A task was deleted. */
export const taskDeletedEvent = defineLiveEvent("tasks.task-deleted", { taskId: taskIdSchema });

/** A private task was shared, so everyone who sees tasks sees it now. */
export const taskShownEvent = defineLiveEvent("tasks.task-shown", { taskId: taskIdSchema });

/** A task was approved or sent back, so its status changed apart from marking done or undoing it. */
export const taskStatusChangedEvent = defineLiveEvent("tasks.task-status-changed", {
  taskId: taskIdSchema,
});

/** A member's points changed; sent to that member and every Parent. */
export const pointsChangedEvent = defineLiveEvent("tasks.points-changed", {
  memberId: z.uuid().describe("The member whose points changed."),
});

/** A reward was made, changed, switched off or on, or deleted; sent to every member with view. */
export const rewardChangedEvent = defineLiveEvent("tasks.reward-changed", {
  rewardId: rewardIdSchema,
});

/** A reward was bought, or a purchase given or turned down; sent to the buyer and every Parent. */
export const purchaseChangedEvent = defineLiveEvent("tasks.purchase-changed", {
  purchaseId: purchaseIdSchema,
  memberId: z.uuid().describe("The member who bought it."),
});

/** A comment was added to a task; sent to everyone who sees the task. */
export const commentAddedEvent = defineLiveEvent("tasks.comment-added", {
  taskId: taskIdSchema,
  commentId: commentIdSchema,
});

/** A comment was deleted from a task; sent to everyone who sees the task. */
export const commentDeletedEvent = defineLiveEvent("tasks.comment-deleted", {
  taskId: taskIdSchema,
  commentId: commentIdSchema,
});

/** Every live event of tasks; they carry ids only. */
export const tasksEvents = [
  taskCreatedEvent,
  taskChangedEvent,
  taskDoneEvent,
  taskUndoneEvent,
  taskDeletedEvent,
  taskShownEvent,
  taskStatusChangedEvent,
  pointsChangedEvent,
  rewardChangedEvent,
  purchaseChangedEvent,
  commentAddedEvent,
  commentDeletedEvent,
] as const;

export type TasksLiveEvent = LiveEventPayload<(typeof tasksEvents)[number]>;
