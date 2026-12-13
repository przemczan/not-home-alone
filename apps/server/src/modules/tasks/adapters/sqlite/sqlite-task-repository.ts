import { and, asc, desc, eq, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import {
  taskCategories,
  taskPriorities,
  type ChecklistStep,
  type Task,
  type TaskCategory,
  type TaskPriority,
} from "../../domain/task.ts";
import type { CompletedPosition, TaskRepository } from "../../ports/task-repository.ts";
import { taskChecklistSteps, tasks } from "./schema.ts";

type TaskRow = typeof tasks.$inferSelect;
type StepRow = typeof taskChecklistSteps.$inferSelect;

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteTaskRepository implements TaskRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  openTasks(familyId: string, viewerId: string, filter?: { readonly assigneeId: string }): Task[] {
    const conditions = [
      eq(tasks.familyId, familyId),
      eq(tasks.status, "open"),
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
    viewerId: string,
    after: CompletedPosition | undefined,
    limit: number,
  ): Task[] {
    const conditions = [eq(tasks.familyId, familyId), eq(tasks.status, "done"), seenBy(viewerId)];
    if (after !== undefined) conditions.push(doneBefore(after));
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

  find(familyId: string, taskId: string): Task | undefined {
    const row = this.#db
      .select()
      .from(tasks)
      .where(and(eq(tasks.familyId, familyId), eq(tasks.id, taskId)))
      .get();
    return row === undefined ? undefined : this.#withSteps(familyId, [row])[0];
  }

  add(task: Task): void {
    this.#db.insert(tasks).values(toTaskRow(task)).run();
    this.#insertSteps(task);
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
  }

  delete(familyId: string, taskId: string): void {
    // Its steps go with it, by the foreign key's cascade.
    this.#db
      .delete(tasks)
      .where(and(eq(tasks.familyId, familyId), eq(tasks.id, taskId)))
      .run();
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

  /** The rows as tasks, in the same order, each with its checklist in order. */
  #withSteps(familyId: string, rows: readonly TaskRow[]): Task[] {
    if (rows.length === 0) return [];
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
    return rows.map((row) => toTask(row, byTask.get(row.id) ?? []));
  }
}

/**
 * Deletes every task and step of the family through `db`, the platform's open transaction: steps
 * first, as they point at their tasks.
 */
export function deleteTasksData(db: Db, familyId: string): void {
  db.delete(taskChecklistSteps).where(eq(taskChecklistSteps.familyId, familyId)).run();
  db.delete(tasks).where(eq(tasks.familyId, familyId)).run();
}

/**
 * Deletes a removed member's private tasks, their steps with them by the foreign key's cascade,
 * through `db`, the removal's transaction. Their shared tasks stay, still naming them
 * (docs/modules/decisions/0012-removed-member-handler.md).
 */
export function deleteMemberPrivateTasks(db: Db, familyId: string, memberId: string): void {
  db.delete(tasks)
    .where(and(eq(tasks.familyId, familyId), eq(tasks.ownerId, memberId), eq(tasks.private, true)))
    .run();
}

/** Shared, or the member's own private task. */
function seenBy(memberId: string): SQL {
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

function toTask(row: TaskRow, steps: readonly StepRow[]): Task {
  const { doneBy, doneAt, category, priority, ...rest } = row;
  // The table's CHECK keeps the two both null or both set.
  return {
    ...rest,
    category: known(taskCategories, category, "category"),
    priority: known(taskPriorities, priority, "priority"),
    done: doneBy === null || doneAt === null ? null : { by: doneBy, at: doneAt },
    checklist: steps.map(toStep),
  };
}

function toStep(row: StepRow): ChecklistStep {
  return { id: row.id, text: row.text, ticked: row.ticked };
}

function toTaskRow(task: Task): TaskRow {
  const { done, checklist: _checklist, ...rest } = task;
  return { ...rest, doneBy: done?.by ?? null, doneAt: done?.at ?? null };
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
