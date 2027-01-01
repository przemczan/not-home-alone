import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";
import { families } from "../../../../platform/database/schema.ts";

/**
 * Accounts' `members` table by its name and key alone, for the foreign keys below. Accounts owns
 * the table; this module reaches accounts only through its index.ts, which loads the whole module
 * (and the contracts' build) into drizzle-kit. Not exported, so drizzle-kit never takes it for a
 * table of this schema.
 */
const membersTable = sqliteTable("members", { id: text("id").primaryKey() });

/** Accounts' `connections` table, as `membersTable`; an ended connection keeps its row. */
const connectionsTable = sqliteTable("connections", { id: text("id").primaryKey() });

// Times are milliseconds since the epoch, read as a `Date`; due dates and times are the family's
// wall clock, as text. Every index starts with `family_id`
// (docs/architecture/decisions/0010-family-key.md). The member columns keep a removed member's id,
// as shared tasks stay under their name (docs/modules/decisions/0012-removed-member-handler.md).

/**
 * A recurring task's series (docs/tasks/decisions/0010-recurring-as-built.md): its rule, the date
 * its schedule counts from and how many copies it made. Each copy is a row of `tasks`.
 */
export const taskSeries = sqliteTable(
  "task_series",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The member who made the series; its copies keep their own owner. */
    ownerId: text("owner_id")
      .notNull()
      .references(() => membersTable.id),
    /** `day`, `week`, `month` or `year`. */
    unit: text("unit", { enum: ["day", "week", "month", "year"] }).notNull(),
    /** Every 1–99 units. */
    interval: integer("interval").notNull(),
    /** A weekly series' weekdays: bit 0 Monday to bit 6 Sunday; null for other units. */
    weekdays: integer("weekdays"),
    /** A monthly series' day of the month, 1–31; null for other units. */
    dayOfMonth: integer("day_of_month"),
    /** `YYYY-MM-DD`: the first copy's due date, or the copy's whose edit last changed the rule. */
    anchorDate: text("anchor_date").notNull(),
    /** `never`, `on` a date or `after` a number of copies. */
    endKind: text("end_kind", { enum: ["never", "on", "after"] }).notNull(),
    /** `YYYY-MM-DD`, the last day a copy may be due; only for `on`. */
    endDate: text("end_date"),
    /** 1–999 copies in all; only for `after`. */
    endCount: integer("end_count"),
    /** Copies made since the anchor, the anchor's own included. */
    copiesMade: integer("copies_made").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("task_series_family_owner_idx").on(table.familyId, table.ownerId),
    check("task_series_unit_check", sql`${table.unit} IN ('day', 'week', 'month', 'year')`),
    check("task_series_interval_check", sql`${table.interval} BETWEEN 1 AND 99`),
    check(
      "task_series_weekdays_check",
      sql`(${table.unit} = 'week') = (${table.weekdays} IS NOT NULL) AND (${table.weekdays} IS NULL OR ${table.weekdays} BETWEEN 1 AND 127)`,
    ),
    check(
      "task_series_day_of_month_check",
      sql`(${table.unit} = 'month') = (${table.dayOfMonth} IS NOT NULL) AND (${table.dayOfMonth} IS NULL OR ${table.dayOfMonth} BETWEEN 1 AND 31)`,
    ),
    check("task_series_end_kind_check", sql`${table.endKind} IN ('never', 'on', 'after')`),
    check(
      "task_series_end_date_check",
      sql`(${table.endKind} = 'on') = (${table.endDate} IS NOT NULL)`,
    ),
    check(
      "task_series_end_count_check",
      sql`(${table.endKind} = 'after') = (${table.endCount} IS NOT NULL) AND (${table.endCount} IS NULL OR ${table.endCount} BETWEEN 1 AND 999)`,
    ),
    check("task_series_copies_made_check", sql`${table.copiesMade} >= 1`),
  ],
);

export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The member who made it; null for a task a connection made. */
    ownerId: text("owner_id").references(() => membersTable.id),
    /** The integration session that made it, such as Home Assistant; null for a member's. */
    ownerConnectionId: text("owner_connection_id").references(() => connectionsTable.id),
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
    /** 0 to 100, set by a Parent; a private task's are 0. */
    points: integer("points").notNull().default(0),
    /** `open`, `waiting-for-approval` or `done` (docs/tasks/decisions/0011-approval-and-points-as-built.md). */
    status: text("status", { enum: ["open", "waiting-for-approval", "done"] }).notNull(),
    /** Who marked it done; null, with `done_at`, while it is open. */
    doneBy: text("done_by").references(() => membersTable.id),
    doneAt: integer("done_at", { mode: "timestamp_ms" }),
    /** Who gets its points: its assignee, or who marked an "anyone" task done; null while open. */
    pointsMemberId: text("points_member_id").references(() => membersTable.id),
    /** The Parent who approved it, with `approved_at`; null unless approved. */
    approvedBy: text("approved_by").references(() => membersTable.id),
    approvedAt: integer("approved_at", { mode: "timestamp_ms" }),
    /** The Parent who last sent it back, when and why, all three or none; cleared once marked done. */
    sentBackBy: text("sent_back_by").references(() => membersTable.id),
    sentBackAt: integer("sent_back_at", { mode: "timestamp_ms" }),
    sentBackReason: text("sent_back_reason"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    /** The series a recurring task is a copy of; null for a task that doesn't repeat. */
    seriesId: text("series_id").references(() => taskSeries.id),
    /** The next copy marking this copy done made; undoing done takes it back while unchanged. */
    nextCopyId: text("next_copy_id").references((): AnySQLiteColumn => tasks.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("tasks_family_series_idx").on(table.familyId, table.seriesId),
    index("tasks_family_status_idx").on(table.familyId, table.status, table.dueDate),
    index("tasks_family_done_idx").on(table.familyId, table.doneAt),
    index("tasks_family_owner_idx").on(table.familyId, table.ownerId),
    check(
      "tasks_owner_check",
      sql`(${table.ownerId} IS NULL) <> (${table.ownerConnectionId} IS NULL) AND (${table.private} = 0 OR ${table.ownerId} IS NOT NULL)`,
    ),
    check("tasks_done_check", sql`(${table.doneBy} IS NULL) = (${table.doneAt} IS NULL)`),
    check("tasks_due_time_check", sql`${table.dueTime} IS NULL OR ${table.dueDate} IS NOT NULL`),
    check("tasks_points_check", sql`${table.points} BETWEEN 0 AND 100`),
    check("tasks_status_check", sql`${table.status} IN ('open', 'waiting-for-approval', 'done')`),
    // Done or waiting has who marked it done; open has none of it. Rows done before approval was
    // built have no points member, so only open is held to have none.
    check(
      "tasks_status_done_check",
      sql`(${table.status} = 'open') = (${table.doneBy} IS NULL) AND (${table.status} <> 'waiting-for-approval' OR ${table.pointsMemberId} IS NOT NULL) AND (${table.status} <> 'open' OR ${table.pointsMemberId} IS NULL)`,
    ),
    check(
      "tasks_approved_check",
      sql`(${table.approvedBy} IS NULL) = (${table.approvedAt} IS NULL) AND (${table.approvedBy} IS NULL OR ${table.status} = 'done')`,
    ),
    check(
      "tasks_sent_back_check",
      sql`(${table.sentBackBy} IS NULL) = (${table.sentBackAt} IS NULL) AND (${table.sentBackBy} IS NULL) = (${table.sentBackReason} IS NULL)`,
    ),
    check("tasks_private_points_check", sql`${table.private} = 0 OR ${table.points} = 0`),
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

/**
 * Comments on tasks (docs/tasks/spec.md, Comments): plain text, a mention stored as the token
 * `<@memberId>`. A comment goes with its task, by the foreign key's cascade, and outlives its
 * author's removal, as accounts keeps the member's row; `deleteData` deletes them.
 */
export const taskComments = sqliteTable(
  "task_comments",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    /** The member who wrote it. */
    authorId: text("author_id")
      .notNull()
      .references(() => membersTable.id),
    /** Trimmed, 1–2000 characters. */
    body: text("body").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("task_comments_family_task_idx").on(table.familyId, table.taskId, table.createdAt),
  ],
);

/**
 * The family's rewards, which members buy with points (docs/tasks/spec.md, Rewards). A deleted
 * reward's row goes; its purchases stay, keeping its name and cost.
 */
export const taskRewards = sqliteTable(
  "task_rewards",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** Trimmed, 1–80 characters. */
    name: text("name").notNull(),
    /** Trimmed, at most 500 characters; empty for none. */
    description: text("description").notNull(),
    /** Points, 1–10,000. */
    cost: integer("cost").notNull(),
    /** One of the contracts' fixed set; null for none. */
    emoji: text("emoji"),
    /** Whether members may buy it; a switched-off one shows only to Parents. */
    active: integer("active", { mode: "boolean" }).notNull(),
    /** The Parent who made it. */
    createdBy: text("created_by")
      .notNull()
      .references(() => membersTable.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("task_rewards_family_name_idx").on(table.familyId, table.name),
    check("task_rewards_cost_check", sql`${table.cost} BETWEEN 1 AND 10000`),
  ],
);

/**
 * Rewards members bought. A row keeps the reward's name, cost and emoji from when it was bought,
 * so an edit never reaches it, and outlives the reward, its `reward_id` set to null, and its buyer's
 * removal; `deleteData` deletes them.
 */
export const taskRewardPurchases = sqliteTable(
  "task_reward_purchases",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The reward bought; null once it is deleted. */
    rewardId: text("reward_id").references(() => taskRewards.id, { onDelete: "set null" }),
    /** The reward's name when it was bought. */
    rewardName: text("reward_name").notNull(),
    /** The reward's emoji when it was bought; null for none. */
    rewardEmoji: text("reward_emoji"),
    /** The points it cost when it was bought, which turning it down gives back. */
    points: integer("points").notNull(),
    /** The member who bought it. */
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** `waiting`, `given` or `turned-down`. */
    status: text("status", { enum: ["waiting", "given", "turned-down"] }).notNull(),
    boughtAt: integer("bought_at", { mode: "timestamp_ms" }).notNull(),
    /** The Parent who gave it or turned it down, with `decided_at`; null while it waits. */
    decidedBy: text("decided_by").references(() => membersTable.id),
    decidedAt: integer("decided_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("task_reward_purchases_family_member_idx").on(
      table.familyId,
      table.memberId,
      table.boughtAt,
    ),
    index("task_reward_purchases_family_status_idx").on(
      table.familyId,
      table.status,
      table.boughtAt,
    ),
    index("task_reward_purchases_family_reward_idx").on(table.familyId, table.rewardId),
    check("task_reward_purchases_points_check", sql`${table.points} BETWEEN 1 AND 10000`),
    check(
      "task_reward_purchases_status_check",
      sql`${table.status} IN ('waiting', 'given', 'turned-down')`,
    ),
    // Decided has who and when; waiting has neither.
    check(
      "task_reward_purchases_decided_check",
      sql`(${table.decidedBy} IS NULL) = (${table.decidedAt} IS NULL) AND (${table.status} = 'waiting') = (${table.decidedBy} IS NULL)`,
    ),
  ],
);

/**
 * Every change to a member's points (docs/tasks/decisions/0011-approval-and-points-as-built.md):
 * a total is the sum of the member's rows, so rows are only added. A row outlives its task, its
 * `task_id` set to null and its title kept, and its member's removal; `deleteData` deletes them.
 * A reward's entry names its purchase, whose name the history shows.
 */
export const taskPointsEntries = sqliteTable(
  "task_points_entries",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The member whose points changed. */
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** `task-approved`, `approval-undone`, `by-hand`, `reward-bought` or `reward-refunded`. */
    kind: text("kind", {
      enum: ["task-approved", "approval-undone", "by-hand", "reward-bought", "reward-refunded"],
    }).notNull(),
    /** Points added, or taken away when below 0; never 0. */
    amount: integer("amount").notNull(),
    /** A change by hand's reason; null for the others. */
    reason: text("reason"),
    /** The task the points were for; null for a change by hand, or once the task is deleted. */
    taskId: text("task_id").references(() => tasks.id, { onDelete: "set null" }),
    /** The task's title when the points changed, kept once it is deleted; null for a change by hand. */
    taskTitle: text("task_title"),
    /** The purchase a `reward-bought` or `reward-refunded` entry is for; null for the others. */
    purchaseId: text("purchase_id").references(() => taskRewardPurchases.id),
    /** Who made the change: who approved, marked done, undid it or changed it by hand. */
    byMemberId: text("by_member_id")
      .notNull()
      .references(() => membersTable.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("task_points_entries_family_member_idx").on(
      table.familyId,
      table.memberId,
      table.createdAt,
      table.id,
    ),
    check("task_points_entries_amount_check", sql`${table.amount} <> 0`),
    check(
      "task_points_entries_kind_check",
      sql`${table.kind} IN ('task-approved', 'approval-undone', 'by-hand', 'reward-bought', 'reward-refunded')`,
    ),
    check(
      "task_points_entries_purchase_check",
      sql`(${table.kind} IN ('reward-bought', 'reward-refunded')) = (${table.purchaseId} IS NOT NULL)`,
    ),
    check(
      "task_points_entries_by_hand_check",
      sql`(${table.kind} = 'by-hand') = (${table.reason} IS NOT NULL)`,
    ),
  ],
);

/**
 * A member's task reminder setting (docs/tasks/decisions/0012-reminders-as-built.md), only when it
 * differs from the defaults, 08:00 and 60 minutes: saving the defaults deletes the row.
 */
export const taskReminderSettings = sqliteTable(
  "task_reminder_settings",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** When a date-only task reminds on its due day: minutes since midnight in the member's zone. */
    dayMinute: integer("day_minute").notNull(),
    /** How many minutes before a timed task's due moment it reminds. */
    minutesBefore: integer("minutes_before").notNull(),
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.familyId, table.memberId] }),
    check("task_reminder_settings_day_minute_check", sql`${table.dayMinute} BETWEEN 0 AND 1439`),
    check(
      "task_reminder_settings_minutes_before_check",
      sql`${table.minutesBefore} IN (0, 5, 10, 15, 30, 60, 120, 180, 1440)`,
    ),
  ],
);
