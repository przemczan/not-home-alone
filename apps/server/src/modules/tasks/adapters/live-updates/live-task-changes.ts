import {
  taskChangedEvent,
  taskCreatedEvent,
  taskDeletedEvent,
  taskDoneEvent,
  taskShownEvent,
  taskUndoneEvent,
  type TasksLiveEvent,
} from "@nothomealone/contracts";
import type { LiveEvents, PublishOptions } from "../../../../platform/live-updates/live-events.ts";
import type { ChangedTask, TaskChanges } from "../../ports/task-changes.ts";

/** Everyone with view on the module, who all see a shared task. */
const everyoneWithView: PublishOptions = { audience: { kind: "module" } };

/** Sends the module's changes to open screens as its live events: a private task's to its owner alone. */
export class LiveTaskChanges implements TaskChanges {
  readonly #events: LiveEvents<TasksLiveEvent>;

  constructor(events: LiveEvents<TasksLiveEvent>) {
    this.#events = events;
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
}

/** Only its owner sees a private task, so only they hear of it; a shared task reaches everyone. */
function audienceOf(task: ChangedTask): PublishOptions {
  if (!task.private) return everyoneWithView;
  return { audience: { kind: "members", memberIds: [task.ownerId] } };
}
