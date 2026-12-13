import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { families } from "../../../../platform/database/schema.ts";

/**
 * Accounts' `members` table by its name and key alone, for the foreign keys below. Accounts owns
 * the table; this module reaches accounts only through its index.ts, which loads the whole module
 * (and the contracts' build) into drizzle-kit. Not exported, so drizzle-kit never takes it for a
 * table of this schema.
 */
const membersTable = sqliteTable("members", { id: text("id").primaryKey() });

// Times are milliseconds since the epoch, read as a `Date`; due dates and times are the family's
// wall clock, as text. Every index starts with `family_id`
// (docs/architecture/decisions/0010-family-key.md). The member columns keep a removed member's id,
// as shared tasks stay under their name (docs/modules/decisions/0012-removed-member-handler.md).

export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    ownerId: text("owner_id")
      .notNull()
      .references(() => membersTable.id),
    /** Trimmed, 1–120 characters. */
    title: text("title").notNull(),
    /** Trimmed, at most 2000 characters; empty for none. */
    description: text("description").notNull(),
    /** One of the domain's fixed categories; a text, so the list can grow without a migration. */
    category: text("category").notNull(),
    /** `low`, `medium` or `high`. */
    priority: text("priority").notNull(),
    /** The member it is given to; null for "anyone". A private task's is its owner. */
    assigneeId: text("assignee_id").references(() => membersTable.id),
    /** Only its owner sees a private task. */
    private: integer("private", { mode: "boolean" }).notNull(),
    /** `YYYY-MM-DD`, or null for none. */
    dueDate: text("due_date"),
    /** `HH:MM`, or null for none; only with a due date. */
    dueTime: text("due_time"),
    /** 0 to 100; a Parent sets them in a later part. */
    points: integer("points").notNull().default(0),
    /** `open` or `done`; a text, so a state waiting for approval can be added later. */
    status: text("status", { enum: ["open", "done"] }).notNull(),
    /** Who marked it done; null, with `done_at`, while it is open. */
    doneBy: text("done_by").references(() => membersTable.id),
    doneAt: integer("done_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("tasks_family_status_idx").on(table.familyId, table.status, table.dueDate),
    index("tasks_family_done_idx").on(table.familyId, table.doneAt),
    index("tasks_family_owner_idx").on(table.familyId, table.ownerId),
    check("tasks_done_check", sql`(${table.doneBy} IS NULL) = (${table.doneAt} IS NULL)`),
    check("tasks_due_time_check", sql`${table.dueTime} IS NULL OR ${table.dueDate} IS NOT NULL`),
    check("tasks_points_check", sql`${table.points} BETWEEN 0 AND 100`),
    check("tasks_status_check", sql`${table.status} IN ('open', 'done')`),
  ],
);

export const taskChecklistSteps = sqliteTable(
  "task_checklist_steps",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    /** The step's place on its checklist, from 0. */
    position: integer("position").notNull(),
    /** Trimmed, 1–200 characters. */
    text: text("text").notNull(),
    ticked: integer("ticked", { mode: "boolean" }).notNull(),
  },
  (table) => [
    index("task_checklist_steps_family_task_idx").on(table.familyId, table.taskId, table.position),
  ],
);
