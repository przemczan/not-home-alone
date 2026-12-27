import { InvalidTaskCursor } from "../domain/errors.ts";
import { inOpenOrder, type Task } from "../domain/task.ts";
import type { CompletedFilter, TaskRepository } from "../ports/task-repository.ts";
import type { Actor, Viewer } from "./actor.ts";
import { decodeCursor, encodeCursor } from "./page-cursor.ts";

/** Which tasks: the open and waiting ones given to the actor, every one of those they see, or the done ones. */
export type TaskView = "mine" | "all" | "completed";

/** How many done tasks a page of Completed holds; the contracts' `COMPLETED_PAGE_SIZE`. */
export const COMPLETED_PAGE_SIZE = 30;

export interface TaskPage {
  readonly tasks: readonly Task[];
  /** Where Completed's next page starts; null on its last page, and for the open views. */
  readonly nextCursor: string | null;
}

/**
 * The tasks of a view, of those the viewer sees: shared ones and their own private ones. The open
 * views, which hold waiting tasks too, come whole, by due date, none last, then priority, high first, then oldest made first;
 * Completed comes newest done first, a page at a time.
 */
export class ListTasks {
  readonly #tasks: TaskRepository;

  constructor(tasks: TaskRepository) {
    this.#tasks = tasks;
  }

  /** Throws `InvalidTaskCursor` for a cursor this list never answered. */
  execute(viewer: Viewer, view: Exclude<TaskView, "mine">, cursor?: string): TaskPage {
    if (view === "completed") return this.completed(viewer, cursor);
    return openPage(this.#tasks.openTasks(viewer.familyId, viewer.memberId));
  }

  /** The `mine` view, which only a member has. */
  givenTo({ familyId, memberId }: Pick<Actor, "familyId" | "memberId">): TaskPage {
    return openPage(this.#tasks.openTasks(familyId, memberId, { assigneeId: memberId }));
  }

  /** A page of the done tasks the filter lets through; throws as `execute` does. */
  completed(viewer: Viewer, cursor: string | undefined, filter?: CompletedFilter): TaskPage {
    const position =
      cursor === undefined ? undefined : decodeCursor(cursor, () => new InvalidTaskCursor());
    const after = position === undefined ? undefined : { doneAt: position.at, id: position.id };
    const rows = this.#tasks.completedTasks(
      viewer.familyId,
      viewer.memberId,
      after,
      COMPLETED_PAGE_SIZE + 1,
      filter,
    );
    const page = rows.slice(0, COMPLETED_PAGE_SIZE);
    const last = page.at(-1);
    return {
      tasks: page,
      nextCursor:
        rows.length > COMPLETED_PAGE_SIZE && last !== undefined
          ? encodeCursor({ at: last.done?.at ?? new Date(0), id: last.id })
          : null,
    };
  }
}

function openPage(tasks: readonly Task[]): TaskPage {
  return { tasks: inOpenOrder(tasks), nextCursor: null };
}
