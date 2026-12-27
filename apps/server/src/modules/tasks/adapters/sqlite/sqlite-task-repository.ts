import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { ItemsMadeThrough } from "../../../../platform/modules/index.ts";
import {
  taskCategories,
  taskPriorities,
  type ChecklistStep,
  type Task,
  type TaskCategory,
  type TaskPriority,
} from "../../domain/task.ts";
import type { Repeat } from "../../domain/series.ts";
import type {
  CompletedFilter,
  CompletedPosition,
  TaskRepository,
} from "../../ports/task-repository.ts";
import { taskChecklistSteps, taskComments, tasks, taskSeries } from "./schema.ts";
import { repeatOf } from "./sqlite-series-repository.ts";

type TaskRow = typeof tasks.$inferSelect;
type StepRow = typeof taskChecklistSteps.$inferSelect;

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteTaskRepository implements TaskRepository {
  readonly #db: Db;
  readonly #madeThrough: ItemsMadeThrough;

  constructor(db: Db, madeThrough: ItemsMadeThrough) {
    this.#db = db;
    this.#madeThrough = madeThrough;
  }

  openTasks(
    familyId: string,
    viewerId: string | null,
    filter?: { readonly assigneeId: string },
  ): Task[] {
    // Waiting tasks show with the open ones, so a Child sees what waits and a Parent what to approve.
    const conditions = [
      eq(tasks.familyId, familyId),
      inArray(tasks.status, ["open", "waiting-for-approval"]),
      seenBy(viewerId),
      ...(filter === undefined ? [] : [eq(tasks.assigneeId, filter.assigneeId)]),
    ];
    return this.#withSteps(
      familyId,
      this.#db
        .select()
        .from(tasks)
        .where(and(...conditions))
        .all(),
    );
  }

  completedTasks(
    familyId: string,
    viewerId: string | null,
    after: CompletedPosition | undefined,
    limit: number,
    { assigneeId, dueFrom, dueTo }: CompletedFilter = {},
  ): Task[] {
    const conditions = [eq(tasks.familyId, familyId), eq(tasks.status, "done"), seenBy(viewerId)];
    if (after !== undefined) conditions.push(doneBefore(after));
    if (assigneeId === null) conditions.push(isNull(tasks.assigneeId));
    else if (assigneeId !== undefined) conditions.push(eq(tasks.assigneeId, assigneeId));
    if (dueFrom !== undefined) conditions.push(gte(tasks.dueDate, dueFrom));
    if (dueTo !== undefined) conditions.push(lte(tasks.dueDate, dueTo));
    return this.#withSteps(
      familyId,
      this.#db
        .select()
        .from(tasks)
        .where(and(...conditions))
        .orderBy(desc(tasks.doneAt), desc(tasks.id))
        .limit(limit)
        .all(),
    );
  }

  holding(familyId: string, viewerId: string, words: readonly string[], limit: number): Task[] {
    return this.#withSteps(
      familyId,
      this.#db
        .select()
        .from(tasks)
        .where(
          and(
            eq(tasks.familyId, familyId),
            seenBy(viewerId),
            sql`text_matches(${tasks.title} || char(10) || ${tasks.description}, ${words.join(" ")})`,
          ),
        )
        .orderBy(asc(eq(tasks.status, "done")), desc(tasks.createdAt), desc(tasks.id))
        .limit(limit)
        .all(),
    );
  }

  find(familyId: string, taskId: string): Task | undefined {
    const row = this.#db
      .select()
      .from(tasks)
      .where(and(eq(tasks.familyId, familyId), eq(tasks.id, taskId)))
      .get();
    return row === undefined ? undefined : this.#withSteps(familyId, [row])[0];
  }

  openCopies(familyId: string, seriesId: string): Task[] {
    return this.#withSteps(
      familyId,
      this.#db
        .select()
        .from(tasks)
        .where(
          and(eq(tasks.familyId, familyId), eq(tasks.seriesId, seriesId), eq(tasks.status, "open")),
        )
        .all(),
    );
  }

  openDatedGivenTo(familyId: string, memberId: string): Task[] {
    return this.#withSteps(
      familyId,
      this.#db
        .select()
        .from(tasks)
        .where(
          and(
            eq(tasks.familyId, familyId),
            eq(tasks.assigneeId, memberId),
            eq(tasks.status, "open"),
            isNotNull(tasks.dueDate),
          ),
        )
        .all(),
    );
  }

  add(task: Task): void {
    this.#insert(task);
    this.#madeThrough.added(task.id);
  }

  addNextCopy(copy: Task, previousId: string): void {
    this.#insert(copy);
    this.#madeThrough.continued(copy.id, previousId);
  }

  update(task: Task): void {
    const { id: _id, familyId: _familyId, createdAt: _createdAt, ...fields } = toTaskRow(task);
    this.#db
      .update(tasks)
      .set(fields)
      .where(and(eq(tasks.familyId, task.familyId), eq(tasks.id, task.id)))
      .run();
    this.#db
      .delete(taskChecklistSteps)
      .where(
        and(eq(taskChecklistSteps.familyId, task.familyId), eq(taskChecklistSteps.taskId, task.id)),
      )
      .run();
    this.#insertSteps(task);
    this.#madeThrough.changed(task.id);
  }

  delete(familyId: string, taskId: string): void {
    // Its steps and comments go with it, by the foreign keys' cascade.
    this.#db
      .delete(tasks)
      .where(and(eq(tasks.familyId, familyId), eq(tasks.id, taskId)))
      .run();
    this.#madeThrough.removed([taskId]);
  }

  /**
   * Whether the member sees the task now: it is of their family, and shared or their own. Asked by
   * notification delivery, which names the member but not the family, so the family is the
   * member's own.
   */
  visibleTo(taskId: string, memberId: string): boolean {
    const row = this.#db
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(
          eq(tasks.id, taskId),
          sql`${tasks.familyId} = (SELECT family_id FROM members WHERE id = ${memberId})`,
          seenBy(memberId),
        ),
      )
      .get();
    return row !== undefined;
  }

  #insert(task: Task): void {
    this.#db.insert(tasks).values(toTaskRow(task)).run();
    this.#insertSteps(task);
  }

  #insertSteps(task: Task): void {
    if (task.checklist.length === 0) return;
    this.#db
      .insert(taskChecklistSteps)
      .values(
        task.checklist.map((step, position) => ({
          ...step,
          familyId: task.familyId,
          taskId: task.id,
          position,
        })),
      )
      .run();
  }

  /** The rows as tasks, in the same order, each with its checklist in order and its series' repeat. */
  #withSteps(familyId: string, rows: readonly TaskRow[]): Task[] {
    if (rows.length === 0) return [];
    const repeats = this.#repeatsOf(familyId, rows);
    const steps = this.#db
      .select()
      .from(taskChecklistSteps)
      .where(
        and(
          eq(taskChecklistSteps.familyId, familyId),
          inArray(
            taskChecklistSteps.taskId,
            rows.map((row) => row.id),
          ),
        ),
      )
      .orderBy(asc(taskChecklistSteps.taskId), asc(taskChecklistSteps.position))
      .all();
    const byTask = Map.groupBy(steps, (step) => step.taskId);
    return rows.map((row) =>
      toTask(
        row,
        byTask.get(row.id) ?? [],
        row.seriesId === null ? null : (repeats.get(row.seriesId) ?? null),
      ),
    );
  }

  #repeatsOf(familyId: string, rows: readonly TaskRow[]): Map<string, Repeat> {
    const seriesIds = [
      ...new Set(rows.flatMap((row) => (row.seriesId === null ? [] : [row.seriesId]))),
    ];
    if (seriesIds.length === 0) return new Map();
    const seriesRows = this.#db
      .select()
      .from(taskSeries)
      .where(and(eq(taskSeries.familyId, familyId), inArray(taskSeries.id, seriesIds)))
      .all();
    return new Map(seriesRows.map((row) => [row.id, repeatOf(row)]));
  }
}

/**
 * Deletes every task, step, comment and series of the family through `db`, the platform's open
 * transaction: steps and comments first, as they point at their tasks, and series last, as tasks
 * point at them. The points history is rewards' data and stays: its entries' foreign key sets their
 * `task_id` to null, and they keep the task's title (docs/rewards/spec.md, Points).
 */
export function deleteTasksData(db: Db, familyId: string): void {
  db.delete(taskChecklistSteps).where(eq(taskChecklistSteps.familyId, familyId)).run();
  db.delete(taskComments).where(eq(taskComments.familyId, familyId)).run();
  db.delete(tasks).where(eq(tasks.familyId, familyId)).run();
  db.delete(taskSeries).where(eq(taskSeries.familyId, familyId)).run();
}

/**
 * Deletes a removed member's private tasks, their steps and comments with them by the foreign
 * keys' cascade, through `db`, the removal's transaction. Their shared tasks stay, still naming
 * them, and so do their comments on any shared task
 * (docs/modules/decisions/0012-removed-member-handler.md). Answers the deleted tasks' ids.
 */
export function deleteMemberPrivateTasks(db: Db, familyId: string, memberId: string): string[] {
  const deleted = db
    .delete(tasks)
    .where(and(eq(tasks.familyId, familyId), eq(tasks.ownerId, memberId), eq(tasks.private, true)))
    .returning({ id: tasks.id })
    .all();
  deleteMemberPrivateSeries(db, familyId, memberId);
  return deleted.map(({ id }) => id);
}

/**
 * Deletes the member's series no task is a copy of any more: once their private copies are gone,
 * those are their private series. A series with a shared copy left stays, as the copy does.
 */
function deleteMemberPrivateSeries(db: Db, familyId: string, memberId: string): void {
  db.delete(taskSeries)
    .where(
      and(
        eq(taskSeries.familyId, familyId),
        eq(taskSeries.ownerId, memberId),
        notExists(
          db
            .select({ id: tasks.id })
            .from(tasks)
            .where(and(eq(tasks.familyId, familyId), eq(tasks.seriesId, taskSeries.id))),
        ),
      ),
    )
    .run();
}

/** Shared, or the member's own private task; shared only for null, an integration session. */
function seenBy(memberId: string | null): SQL {
  if (memberId === null) return eq(tasks.private, false);
  const seen = or(eq(tasks.private, false), eq(tasks.ownerId, memberId));
  if (seen === undefined) throw new Error("A visibility condition came out empty");
  return seen;
}

function doneBefore(position: CompletedPosition): SQL {
  const before = or(
    lt(tasks.doneAt, position.doneAt),
    and(eq(tasks.doneAt, position.doneAt), lt(tasks.id, position.id)),
  );
  if (before === undefined) throw new Error("A cursor condition came out empty");
  return before;
}

function toTask(row: TaskRow, steps: readonly StepRow[], repeat: Repeat | null): Task {
  const {
    doneBy,
    doneAt,
    approvedBy,
    approvedAt,
    sentBackBy,
    sentBackAt,
    sentBackReason,
    category,
    priority,
    ...rest
  } = row;
  // The table's CHECKs keep each group's columns all null or all set.
  return {
    ...rest,
    category: known(taskCategories, category, "category"),
    priority: known(taskPriorities, priority, "priority"),
    done: doneBy === null || doneAt === null ? null : { by: doneBy, at: doneAt },
    approval:
      approvedBy === null || approvedAt === null ? null : { by: approvedBy, at: approvedAt },
    sentBack:
      sentBackBy === null || sentBackAt === null || sentBackReason === null
        ? null
        : { by: sentBackBy, at: sentBackAt, reason: sentBackReason },
    checklist: steps.map(toStep),
    repeat: row.seriesId === null ? null : repeat,
  };
}

function toStep(row: StepRow): ChecklistStep {
  return { id: row.id, text: row.text, ticked: row.ticked };
}

function toTaskRow(task: Task): TaskRow {
  const { done, approval, sentBack, checklist: _checklist, repeat: _repeat, ...rest } = task;
  return {
    ...rest,
    doneBy: done?.by ?? null,
    doneAt: done?.at ?? null,
    approvedBy: approval?.by ?? null,
    approvedAt: approval?.at ?? null,
    sentBackBy: sentBack?.by ?? null,
    sentBackAt: sentBack?.at ?? null,
    sentBackReason: sentBack?.reason ?? null,
  };
}

/** A stored text as one of the domain's values; one no release writes fails loudly. */
function known<Value extends TaskCategory | TaskPriority>(
  values: readonly Value[],
  text: string,
  what: string,
): Value {
  const value = values.find((each) => each === text);
  if (value === undefined)
    throw new Error(`A task has the unknown ${what} ${JSON.stringify(text)}`);
  return value;
}
