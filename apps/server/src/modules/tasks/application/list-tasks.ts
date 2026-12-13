import { InvalidTaskCursor } from "../domain/errors.ts";
import { inOpenOrder, type Task } from "../domain/task.ts";
import type { CompletedPosition, TaskRepository } from "../ports/task-repository.ts";
import type { Actor } from "./actor.ts";

/** Which tasks: the open ones given to the actor, every open one they see, or the done ones. */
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
 * views come whole, by due date, none last, then priority, high first, then oldest made first;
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
    const after = cursor === undefined ? undefined : decodeCursor(cursor);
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
        rows.length > COMPLETED_PAGE_SIZE && last !== undefined ? encodeCursor(last) : null,
    };
  }
}

function encodeCursor(task: Task): string {
  return Buffer.from(JSON.stringify([task.done?.at.getTime() ?? 0, task.id])).toString("base64url");
}

function decodeCursor(cursor: string): CompletedPosition {
  try {
    const decoded: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (Array.isArray(decoded) && decoded.length === 2) {
      const [doneAt, id]: unknown[] = decoded;
      if (typeof doneAt === "number" && Number.isSafeInteger(doneAt) && typeof id === "string") {
        return { doneAt: new Date(doneAt), id };
      }
    }
  } catch {
    // Not base64url JSON: as invalid as any other made-up cursor.
  }
  throw new InvalidTaskCursor();
}
