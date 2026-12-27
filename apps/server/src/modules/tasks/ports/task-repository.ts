import type { Task } from "../domain/task.ts";

/** Where a page of done tasks starts: after the task done at `doneAt` with `id`, newest first. */
export interface CompletedPosition {
  readonly doneAt: Date;
  readonly id: string;
}

/** Which done tasks; what is left out lets every one through. */
export interface CompletedFilter {
  /** Null for those given to anyone. */
  readonly assigneeId?: string | null | undefined;
  /** The first and last day they may be due, which leave out tasks without one. */
  readonly dueFrom?: string | undefined;
  readonly dueTo?: string | undefined;
}

/**
 * The family's tasks with their checklists; every call names the family it reads or changes, and an
 * id of another family is never found. "Seen by" a member means shared, or their own private task;
 * by null, an integration session, shared only.
 */
export interface TaskRepository {
  /**
   * The family's open and waiting tasks the member sees, in no particular order; only theirs with
   * `assigneeId`.
   */
  openTasks(
    familyId: string,
    viewerId: string | null,
    filter?: { readonly assigneeId: string },
  ): Task[];
  /** Up to `limit` done tasks the member sees, newest done first (then by id), after `after`. */
  completedTasks(
    familyId: string,
    viewerId: string | null,
    after: CompletedPosition | undefined,
    limit: number,
    filter?: CompletedFilter,
  ): Task[];
  /**
   * Up to `limit` tasks the member sees whose title and description hold every word, each word
   * typed the start of one of theirs: those not done yet first, then the latest made.
   */
  holding(familyId: string, viewerId: string, words: readonly string[], limit: number): Task[];
  find(familyId: string, taskId: string): Task | undefined;
  /** The series' open copies, whoever sees them, in no particular order; never a waiting one. */
  openCopies(familyId: string, seriesId: string): Task[];
  /** The open tasks with a due date given to the member, private ones too, in no particular order. */
  openDatedGivenTo(familyId: string, memberId: string): Task[];
  add(task: Task): void;
  /** Adds a series' next copy, made after the copy with the id. */
  addNextCopy(copy: Task, previousId: string): void;
  /** Saves every field of the task and its checklist as it is now; its series is saved apart. */
  update(task: Task): void;
  /** Deletes the task with its checklist and comments. */
  delete(familyId: string, taskId: string): void;
}
