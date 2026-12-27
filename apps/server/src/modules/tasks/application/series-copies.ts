import { randomUUID } from "node:crypto";
import { nextCopyDue, withCopyMade, withCopyTakenBack } from "../domain/series.ts";
import { isUnchangedCopy, nextCopyOf, type Task } from "../domain/task.ts";
import { mayBeGiven } from "./assignees.ts";
import { deleteTask, type DeletedTask } from "./task-deletion.ts";
import type { TaskWriting } from "./writing.ts";

/** What became of the next copy marking a copy done made, once that is undone. */
export type NextCopyOutcome = "removed" | "kept" | "none";

export interface NextCopyRemoval {
  readonly outcome: NextCopyOutcome;
  /** The copy removed, for its deleted event and notifications; null unless removed. */
  readonly removed: DeletedTask | null;
}

/**
 * Makes the series' next copy after `current`, done or deleted, inside the caller's transaction
 * (docs/tasks/decisions/0010-recurring-as-built.md): only when the series has no other open copy
 * and isn't over, due on the next schedule date after the later of the current copy's due date and
 * today in the family's time zone, with its own reminder. It sends no "a task was given to you": the
 * caller publishes the created event in the transaction, sent once it commits. Answers the copy, or
 * null when none was made.
 */
export function makeNextCopy(writing: TaskWriting, current: Task, at: Date): Task | null {
  const { tasks, series: seriesRepository, calendar, members, reminders } = writing;
  if (current.seriesId === null || current.dueDate === null) return null;
  const series = seriesRepository.find(current.familyId, current.seriesId);
  if (series === undefined) return null;
  const otherOpen = tasks
    .openCopies(current.familyId, series.id)
    .some((copy) => copy.id !== current.id);
  if (otherOpen) return null;
  const dueDate = nextCopyDue(series, current.dueDate, calendar.today());
  if (dueDate === null) return null;
  const copy = nextCopyOf(
    { ...current, repeat: series.repeat },
    {
      id: randomUUID(),
      dueDate,
      stepId: randomUUID,
      assigneeAllowed: current.assigneeId === null || mayBeGiven(members, current.assigneeId),
    },
    at,
  );
  tasks.addNextCopy(copy, current.id);
  reminders.syncTask(copy);
  seriesRepository.update(withCopyMade(series, at));
  return copy;
}

/**
 * Takes back the next copy a copy's marking done made, inside the caller's transaction, when nobody
 * has changed it since; a changed one is kept, so two copies may be open. Comments on the copy
 * don't count as changing it: they go with it. Undoing done and sending
 * a task back use it.
 */
export function removeUnchangedNextCopy(
  writing: TaskWriting,
  familyId: string,
  nextCopyId: string | null,
  at: Date,
): NextCopyRemoval {
  const { tasks, series: seriesRepository } = writing;
  if (nextCopyId === null) return { outcome: "none", removed: null };
  const next = tasks.find(familyId, nextCopyId);
  if (next === undefined) return { outcome: "none", removed: null };
  if (!isUnchangedCopy(next)) return { outcome: "kept", removed: null };
  const removed = deleteTask(writing, next);
  if (next.seriesId !== null) {
    const series = seriesRepository.find(familyId, next.seriesId);
    if (series !== undefined) seriesRepository.update(withCopyTakenBack(series, at));
  }
  return { outcome: "removed", removed };
}
