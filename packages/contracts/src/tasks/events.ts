import { defineLiveEvent, type LiveEventPayload } from "../live-updates/events.ts";
import { taskIdSchema } from "./routes.ts";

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

/** Every live event of tasks; they carry ids only. */
export const tasksEvents = [
  taskCreatedEvent,
  taskChangedEvent,
  taskDoneEvent,
  taskUndoneEvent,
  taskDeletedEvent,
  taskShownEvent,
] as const;

export type TasksLiveEvent = LiveEventPayload<(typeof tasksEvents)[number]>;
