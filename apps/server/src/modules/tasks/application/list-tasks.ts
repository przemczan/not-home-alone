import { InvalidTaskCursor } from "../domain/errors.ts";
import { inOpenOrder, type Task } from "../domain/task.ts";
import type { TaskRepository } from "../ports/task-repository.ts";
import type { Actor } from "./actor.ts";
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
 * The tasks of a view, of those the actor sees: shared ones and their own private ones. The open
 * views, which hold waiting tasks too, come whole, by due date, none last, then priority, high first, then oldest made first;
 * Completed comes newest done first, a page at a time.
 */
export class ListTasks {
  readonly #tasks: TaskRepository;

  constructor(tasks: TaskRepository) {
    this.#tasks = tasks;
  }

  /** Throws `InvalidTaskCursor` for a cursor this list never answered. */
  execute(actor: Actor, view: TaskView, cursor?: string): TaskPage {
    if (view === "completed") return this.#completed(actor, cursor);
    const open = this.#tasks.openTasks(
      actor.familyId,
      actor.memberId,
      view === "mine" ? { assigneeId: actor.memberId } : undefined,
    );
    return { tasks: inOpenOrder(open), nextCursor: null };
  }

  #completed(actor: Actor, cursor: string | undefined): TaskPage {
    const position =
      cursor === undefined ? undefined : decodeCursor(cursor, () => new InvalidTaskCursor());
    const after = position === undefined ? undefined : { doneAt: position.at, id: position.id };
    const rows = this.#tasks.completedTasks(
      actor.familyId,
      actor.memberId,
      after,
      COMPLETED_PAGE_SIZE + 1,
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
