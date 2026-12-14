import { z } from "zod";
import { defineRoute, noContent } from "../route.ts";

/** The module's key, which its routes, events and translation namespace carry. */
export const TASKS_MODULE_KEY = "tasks";

/** docs/tasks/decisions/0009-tasks-core-as-built.md: the limits of a task's texts and checklist. */
export const TASK_TITLE_MAX_LENGTH = 120;
export const TASK_DESCRIPTION_MAX_LENGTH = 2000;
export const CHECKLIST_STEP_MAX_LENGTH = 200;
export const CHECKLIST_MAX_STEPS = 50;
/** docs/tasks/decisions/0010-recurring-as-built.md: the limits of a repeat rule and its end. */
export const REPEAT_INTERVAL_MAX = 99;
export const REPEAT_TIMES_MAX = 999;
/** How many done tasks a page of the Completed view holds. */
export const COMPLETED_PAGE_SIZE = 30;

export const taskIdSchema = z.uuid().describe("The task's id.");
export const checklistStepIdSchema = z.uuid().describe("The checklist step's id.");
const memberIdSchema = z.uuid();

/** A fixed list (tasks 0009), `other` by default. */
export const taskCategories = [
  "homework",
  "cleaning",
  "cooking",
  "outdoor",
  "pet-care",
  "self-care",
  "shopping",
  "other",
] as const;
export const taskCategorySchema = z
  .enum(taskCategories)
  .describe("The task's category, from a fixed list; `other` when not chosen.");
export type TaskCategory = z.infer<typeof taskCategorySchema>;

export const taskPriorities = ["low", "medium", "high"] as const;
export const taskPrioritySchema = z
  .enum(taskPriorities)
  .describe("The task's priority; `medium` when not chosen.");
export type TaskPriority = z.infer<typeof taskPrioritySchema>;

/** docs/tasks/decisions/0011-approval-and-points-as-built.md: a task's points and a change by hand. */
export const TASK_POINTS_MAX = 100;
export const POINTS_ADJUSTMENT_MAX = 1000;
export const SEND_BACK_REASON_MAX_LENGTH = 200;
export const POINTS_REASON_MAX_LENGTH = 200;
/** docs/tasks/spec.md, Rewards: a reward's texts and cost. */
export const REWARD_NAME_MAX_LENGTH = 80;
export const REWARD_DESCRIPTION_MAX_LENGTH = 500;
export const REWARD_COST_MAX = 10_000;
/** How many entries a page of a member's points history holds. */
export const POINTS_HISTORY_PAGE_SIZE = 30;

/** Tasks 0003: a Child's finished task with points waits for a Parent's approval. */
export const taskStatuses = ["open", "waiting-for-approval", "done"] as const;
export const taskStatusSchema = z
  .enum(taskStatuses)
  .describe(
    "Whether the task is still to do, `open`; marked done by a Child and waiting for a Parent, `waiting-for-approval`; or `done`.",
  );
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const taskPointsSchema = z
  .int()
  .min(0)
  .max(TASK_POINTS_MAX)
  .describe("The task's points, 0–100; only a Parent sets them, and a private task has 0.");

export const taskViews = ["mine", "all", "completed"] as const;
export const taskViewSchema = z
  .enum(taskViews)
  .describe(
    "Which tasks: `mine`, the open and waiting tasks given to the caller; `all`, every open and waiting task they see; `completed`, the done tasks they see, newest done first.",
  );
export type TaskView = z.infer<typeof taskViewSchema>;

export const taskTitleSchema = z
  .string()
  .trim()
  .min(1)
  .max(TASK_TITLE_MAX_LENGTH)
  .describe("The task's title, 1–120 characters once trimmed.");

export const taskDescriptionSchema = z
  .string()
  .trim()
  .max(TASK_DESCRIPTION_MAX_LENGTH)
  .describe("The task's description, at most 2000 characters once trimmed; empty for none.");

export const checklistStepTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(CHECKLIST_STEP_MAX_LENGTH)
  .describe("The step's text, 1–200 characters once trimmed.");

export const dueDateSchema = z.iso
  .date()
  .describe("The day the task is due, `YYYY-MM-DD`, on the family's wall clock.");

export const dueTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .describe("The time the task is due, `HH:MM`, on the family's wall clock; needs a due date.");

export const repeatUnits = ["day", "week", "month", "year"] as const;
export type RepeatUnit = (typeof repeatUnits)[number];

const repeatIntervalSchema = z
  .int()
  .min(1)
  .max(REPEAT_INTERVAL_MAX)
  .describe("Every how many days, weeks, months or years, 1–99.");

/** ISO weekday numbers: 1 is Monday, 7 is Sunday; weeks start on Monday. */
export const weekdaySchema = z.int().min(1).max(7).describe("A weekday, 1 Monday to 7 Sunday.");

export const repeatEndSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("never").describe("The series never ends.") }),
    z.strictObject({
      kind: z.literal("on").describe("No copy is due after `date`."),
      date: dueDateSchema.describe("The last day a copy may be due; not before the due date."),
    }),
    z.strictObject({
      kind: z.literal("after").describe("The series ends once `times` copies were made."),
      times: z
        .int()
        .min(1)
        .max(REPEAT_TIMES_MAX)
        .describe("How many copies, the first included, 1–999."),
    }),
  ])
  .describe("How the series ends.");
export type RepeatEnd = z.infer<typeof repeatEndSchema>;

export const taskRepeatSchema = z
  .discriminatedUnion("unit", [
    z.strictObject({
      unit: z.literal("day").describe("Repeats every `interval` days."),
      interval: repeatIntervalSchema,
      ends: repeatEndSchema,
    }),
    z.strictObject({
      unit: z.literal("week").describe("Repeats every `interval` weeks on `weekdays`."),
      interval: repeatIntervalSchema,
      weekdays: z
        .array(weekdaySchema)
        .min(1)
        .max(7)
        .refine((days) => new Set(days).size === days.length, {
          message: "A weekday is named twice.",
        })
        .describe("The weekdays a copy falls on, at least one."),
      ends: repeatEndSchema,
    }),
    z.strictObject({
      unit: z.literal("month").describe("Repeats every `interval` months on `dayOfMonth`."),
      interval: repeatIntervalSchema,
      dayOfMonth: z
        .int()
        .min(1)
        .max(31)
        .describe("The day of the month; past the month's end, its last day."),
      ends: repeatEndSchema,
    }),
    z.strictObject({
      unit: z.literal("year").describe("Repeats every `interval` years on the first copy's day."),
      interval: repeatIntervalSchema,
      ends: repeatEndSchema,
    }),
  ])
  .describe(
    "How a task repeats: every N days, weeks on chosen weekdays, months on a day of the month, or years on the first copy's day; it needs a due date.",
  );
export type TaskRepeat = z.infer<typeof taskRepeatSchema>;

const assigneeIdSchema = memberIdSchema
  .nullable()
  .describe("The member the task is given to, or null for anyone.");

export const checklistStepSchema = z
  .strictObject({
    id: checklistStepIdSchema,
    text: z.string().describe("The step's text."),
    ticked: z.boolean().describe("Whether the step is ticked."),
  })
  .describe("A step of a task's checklist.");
export type ChecklistStep = z.infer<typeof checklistStepSchema>;

export const sendBackReasonSchema = z
  .string()
  .trim()
  .min(1)
  .max(SEND_BACK_REASON_MAX_LENGTH)
  .describe("Why the task is sent back, 1–200 characters once trimmed.");

export const sentBackSchema = z
  .strictObject({
    by: memberIdSchema.describe("The Parent who sent it back."),
    at: z.iso.datetime().describe("When it was sent back."),
    reason: z.string().describe("Why it was sent back."),
  })
  .describe("A Parent sent the task back, open again, with a reason.");
export type SentBack = z.infer<typeof sentBackSchema>;

export const taskSchema = z
  .strictObject({
    id: taskIdSchema,
    title: z.string().describe("The task's title."),
    description: z.string().describe("The task's description; empty for none."),
    category: taskCategorySchema,
    priority: taskPrioritySchema,
    assigneeId: assigneeIdSchema,
    private: z
      .boolean()
      .describe("Whether only its owner sees the task; a private task is given to its owner."),
    ownerId: memberIdSchema.describe("The member who made the task."),
    dueDate: dueDateSchema.nullable().describe("The day the task is due, or null for none."),
    dueTime: dueTimeSchema.nullable().describe("The time the task is due, or null for none."),
    points: taskPointsSchema,
    status: taskStatusSchema,
    doneBy: memberIdSchema
      .nullable()
      .describe("The member who marked the task done, or null while it is open."),
    doneAt: z.iso.datetime().nullable().describe("When it was marked done, or null."),
    pointsMemberId: memberIdSchema
      .nullable()
      .describe(
        "The member who gets the task's points: its assignee, or whoever marked an `anyone` task done; null while it is open.",
      ),
    approvedBy: memberIdSchema
      .nullable()
      .describe("The Parent who approved the task, or null when it wasn't approved."),
    approvedAt: z.iso.datetime().nullable().describe("When it was approved, or null."),
    sentBack: sentBackSchema
      .nullable()
      .describe("The last time a Parent sent the task back, or null; cleared once it is done."),
    createdAt: z.iso.datetime().describe("When the task was made."),
    checklist: z.array(checklistStepSchema).describe("The task's checklist steps, in order."),
    repeat: taskRepeatSchema
      .nullable()
      .describe("How the task's series repeats, or null for a task that doesn't repeat."),
    seriesId: z
      .uuid()
      .nullable()
      .describe("The series the task is a copy of, or null for a task that doesn't repeat."),
  })
  .describe("A task.");
export type Task = z.infer<typeof taskSchema>;

export const taskPageSchema = z
  .strictObject({
    tasks: z
      .array(taskSchema)
      .describe(
        "Open tasks by due date (none last), then priority (high first), then when made; done tasks newest done first.",
      ),
    nextCursor: z
      .string()
      .nullable()
      .describe("Pass as `cursor` for the next page of Completed; null when this is the last."),
  })
  .describe("The tasks of a view.");
export type TaskPage = z.infer<typeof taskPageSchema>;

export const taskAssigneeSchema = z
  .strictObject({
    memberId: memberIdSchema.describe("The member's id."),
    displayName: z.string().describe("The member's display name."),
  })
  .describe("A member a task may be given to.");
export type TaskAssignee = z.infer<typeof taskAssigneeSchema>;

const newChecklistStepSchema = z
  .strictObject({ text: checklistStepTextSchema })
  .describe("A step of the new task's checklist.");

const changedChecklistStepSchema = z
  .strictObject({
    id: checklistStepIdSchema
      .optional()
      .describe("A kept step's id, which keeps its tick; left out for a new step."),
    text: checklistStepTextSchema,
  })
  .describe("A step of the task's checklist as it is to be.");

export const createTaskSchema = z
  .strictObject({
    title: taskTitleSchema,
    description: taskDescriptionSchema.optional(),
    category: taskCategorySchema.optional(),
    priority: taskPrioritySchema.optional(),
    assigneeId: assigneeIdSchema
      .optional()
      .describe(
        "The member the task is given to, or null for anyone, the default; a private task is given to its owner.",
      ),
    private: z
      .boolean()
      .optional()
      .describe("Whether only the caller sees the task; shared when left out."),
    dueDate: dueDateSchema
      .nullable()
      .optional()
      .describe("The day the task is due, or null for none, the default."),
    dueTime: dueTimeSchema
      .nullable()
      .optional()
      .describe("The time the task is due, or null for none, the default; needs a due date."),
    checklist: z
      .array(newChecklistStepSchema)
      .max(CHECKLIST_MAX_STEPS)
      .optional()
      .describe("The checklist's steps, in order, at most 50."),
    repeat: taskRepeatSchema
      .nullable()
      .optional()
      .describe("How the task repeats, or null for not at all, the default; needs a due date."),
    points: taskPointsSchema
      .optional()
      .describe(
        "The task's points, 0 by default; only a Parent sets more, and a private task has none.",
      ),
  })
  .describe("The new task.");
export type CreateTask = z.infer<typeof createTaskSchema>;

export const changeTaskSchema = z
  .strictObject({
    title: taskTitleSchema.optional(),
    description: taskDescriptionSchema.optional(),
    category: taskCategorySchema.optional(),
    priority: taskPrioritySchema.optional(),
    assigneeId: assigneeIdSchema
      .optional()
      .describe("Gives the task to this member, or to anyone with null; never for a private task."),
    dueDate: dueDateSchema
      .nullable()
      .optional()
      .describe("The day the task is due, or null for none; clearing it clears the time too."),
    dueTime: dueTimeSchema
      .nullable()
      .optional()
      .describe("The time the task is due, or null for none; needs a due date."),
    checklist: z
      .array(changedChecklistStepSchema)
      .max(CHECKLIST_MAX_STEPS)
      .optional()
      .describe("Replaces the checklist's steps, in order, at most 50; kept ids keep their tick."),
    repeat: taskRepeatSchema
      .nullable()
      .optional()
      .describe(
        "How the task repeats from its next copy on, counted from this copy's due date; null stops the repeat.",
      ),
    points: taskPointsSchema
      .optional()
      .describe(
        "The task's points; only a Parent changes them, only while the task is open or waiting, and a private task has none.",
      ),
  })
  .describe("What changes; a field left out stays as it is.");
export type ChangeTask = z.infer<typeof changeTaskSchema>;

export const deleteScopes = ["this", "series"] as const;
export const deleteScopeSchema = z
  .enum(deleteScopes)
  .describe(
    "For a recurring task: `this`, the default, deletes this copy only; `series` deletes every open copy and the repeat, keeping the done copies.",
  );
export type DeleteScope = z.infer<typeof deleteScopeSchema>;

export const nextTaskOutcomes = ["removed", "kept", "none"] as const;
export const nextTaskOutcomeSchema = z
  .enum(nextTaskOutcomes)
  .describe(
    "What became of the next copy marking the task done made: `removed`, as nobody had changed it; `kept`, as someone had; `none` when there was none.",
  );
export type NextTaskOutcome = z.infer<typeof nextTaskOutcomeSchema>;

export const markTaskDoneResultSchema = taskSchema
  .extend({
    nextTaskId: taskIdSchema
      .nullable()
      .describe("The next copy of a recurring task this made, or null for none."),
  })
  .describe("The task as it is now, and the next copy it made.");
export type MarkTaskDoneResult = z.infer<typeof markTaskDoneResultSchema>;

export const undoTaskDoneResultSchema = taskSchema
  .extend({ nextTask: nextTaskOutcomeSchema })
  .describe("The task as it is now, and what became of the next copy it made.");
export type UndoTaskDoneResult = z.infer<typeof undoTaskDoneResultSchema>;

export const rewardIdSchema = z.uuid().describe("The reward's id.");
export const purchaseIdSchema = z.uuid().describe("The purchase's id.");

export const rewardNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(REWARD_NAME_MAX_LENGTH)
  .describe("The reward's name, 1–80 characters once trimmed.");
export const rewardDescriptionSchema = z
  .string()
  .trim()
  .max(REWARD_DESCRIPTION_MAX_LENGTH)
  .describe("What the reward is, up to 500 characters once trimmed; empty for none.");
export const rewardCostSchema = z
  .int()
  .min(1)
  .max(REWARD_COST_MAX)
  .describe("What the reward costs, in points: 1–10,000.");

export const rewardSchema = z
  .strictObject({
    id: rewardIdSchema,
    name: z.string().describe("The reward's name."),
    description: z.string().describe("What the reward is; empty for none."),
    cost: z.int().describe("What the reward costs, in points."),
    active: z
      .boolean()
      .describe("Whether members may buy it; a switched-off reward shows only to Parents."),
    createdBy: memberIdSchema.describe("The Parent who made the reward."),
    createdAt: z.iso.datetime().describe("When the reward was made."),
  })
  .describe("A reward members buy with their points.");
export type Reward = z.infer<typeof rewardSchema>;

export const rewardListSchema = z
  .strictObject({
    rewards: z
      .array(rewardSchema)
      .describe("The active rewards, by name; a Parent's list has the switched-off ones too."),
  })
  .describe("The family's rewards.");
export type RewardList = z.infer<typeof rewardListSchema>;

export const createRewardSchema = z
  .strictObject({
    name: rewardNameSchema,
    description: rewardDescriptionSchema
      .optional()
      .describe("What the reward is; empty by default."),
    cost: rewardCostSchema,
  })
  .describe("The new reward, active.");
export type CreateReward = z.infer<typeof createRewardSchema>;

export const changeRewardSchema = z
  .strictObject({
    name: rewardNameSchema.optional(),
    description: rewardDescriptionSchema.optional(),
    cost: rewardCostSchema
      .optional()
      .describe("The new cost; purchases already made keep what they cost."),
    active: z.boolean().optional().describe("Switches the reward on, true, or off, false."),
  })
  .describe("What changes; a field left out stays as it is.");
export type ChangeReward = z.infer<typeof changeRewardSchema>;

export const purchaseStatuses = ["waiting", "given", "turned-down"] as const;
export const purchaseStatusSchema = z
  .enum(purchaseStatuses)
  .describe(
    "A Child's purchase `waiting` for a Parent; `given`, handed over, as a Parent's purchase is at once; or `turned-down`, its points given back.",
  );
export type PurchaseStatus = z.infer<typeof purchaseStatusSchema>;

export const purchaseSchema = z
  .strictObject({
    id: purchaseIdSchema,
    rewardId: rewardIdSchema
      .optional()
      .describe("The reward bought, while it still exists; left out once it is deleted."),
    rewardName: z.string().describe("The reward's name when it was bought."),
    points: z.int().describe("The points it cost when it was bought, taken from the buyer."),
    memberId: memberIdSchema.describe("The member who bought it."),
    status: purchaseStatusSchema,
    boughtAt: z.iso.datetime().describe("When it was bought."),
    decidedBy: memberIdSchema
      .optional()
      .describe("The Parent who gave it or turned it down; left out while it waits."),
    decidedAt: z.iso
      .datetime()
      .optional()
      .describe("When it was given or turned down; left out while it waits."),
  })
  .describe("A reward a member bought.");
export type Purchase = z.infer<typeof purchaseSchema>;

export const commentIdSchema = z.uuid().describe("The comment's id.");

export const taskCommentSchema = z
  .strictObject({
    id: commentIdSchema,
    taskId: taskIdSchema,
    authorId: memberIdSchema.describe("The member who wrote it, removed or not."),
    body: z
      .string()
      .describe("The comment's plain text; a mention is the token `<@memberId>`, never the name."),
    createdAt: z.iso.datetime().describe("When it was written."),
  })
  .describe("A comment on a task.");
export type TaskComment = z.infer<typeof taskCommentSchema>;

export const taskCommentListSchema = z
  .strictObject({
    comments: z.array(taskCommentSchema).describe("The task's comments, oldest first."),
  })
  .describe("A task's comments.");
export type TaskCommentList = z.infer<typeof taskCommentListSchema>;

// The body's rule (`commentBodySchema`) is checked by the server's domain, answering 422 rather
// than the schemas' 400, as an unknown mention in it does.
export const addCommentSchema = z
  .strictObject({
    body: z
      .string()
      .describe(
        "The comment's plain text, 1–2000 characters once trimmed, else 422 `validation-failed`; a mention is the token `<@memberId>`.",
      ),
  })
  .describe("The new comment.");
export type AddComment = z.infer<typeof addCommentSchema>;

export const purchaseListSchema = z
  .strictObject({
    purchases: z
      .array(purchaseSchema)
      .describe(
        "The caller's own purchases for a Child, every member's for a Parent, newest first; a removed member's waiting purchases are left out of `waiting`.",
      ),
  })
  .describe("Purchases of rewards.");
export type PurchaseList = z.infer<typeof purchaseListSchema>;

export const pointsEntryKinds = [
  "task-approved",
  "approval-undone",
  "by-hand",
  "reward-bought",
  "reward-refunded",
] as const;
export const pointsEntryKindSchema = z
  .enum(pointsEntryKinds)
  .describe(
    "What changed the points: `task-approved`, a task's points added; `approval-undone`, taken back as a done task was undone; `by-hand`, a Parent's change; `reward-bought`, a reward's cost taken; `reward-refunded`, a purchase turned down and its points given back.",
  );
export type PointsEntryKind = z.infer<typeof pointsEntryKindSchema>;

export const pointsReasonSchema = z
  .string()
  .trim()
  .min(1)
  .max(POINTS_REASON_MAX_LENGTH)
  .describe("Why the points change, 1–200 characters once trimmed.");

export const pointsEntrySchema = z
  .strictObject({
    id: z.uuid().describe("The entry's id."),
    memberId: memberIdSchema.describe("The member whose points changed."),
    kind: pointsEntryKindSchema,
    amount: z.int().describe("How many points were added, or taken away when below 0."),
    reason: z.string().optional().describe("A change by hand's reason."),
    taskId: taskIdSchema
      .optional()
      .describe("The task the points were for, while it still exists; left out for none."),
    taskTitle: z
      .string()
      .optional()
      .describe("The task's title when the points changed, kept once the task is deleted."),
    purchaseId: purchaseIdSchema
      .optional()
      .describe("The purchase a `reward-bought` or `reward-refunded` entry is for."),
    rewardName: z
      .string()
      .optional()
      .describe(
        "The reward's name when it was bought, for a `reward-bought` or `reward-refunded` entry.",
      ),
    byMemberId: memberIdSchema.describe(
      "Who made the change: the approving Parent, the Parent who undid it, who changed it by hand, the buyer, or the Parent who turned the purchase down.",
    ),
    createdAt: z.iso.datetime().describe("When the points changed."),
  })
  .describe("A change to a member's points.");
export type PointsEntry = z.infer<typeof pointsEntrySchema>;

export const pointsTotalSchema = z
  .strictObject({
    memberId: memberIdSchema.describe("The member's id."),
    displayName: z.string().describe("The member's display name."),
    points: z.int().describe("The sum of the member's points entries; may be below 0."),
  })
  .describe("A member's points total.");
export type PointsTotal = z.infer<typeof pointsTotalSchema>;

export const pointsTotalsSchema = z
  .strictObject({
    totals: z
      .array(pointsTotalSchema)
      .describe(
        "The caller's own total for a Child; every member's, by display name, for a Parent.",
      ),
  })
  .describe("Points totals.");
export type PointsTotals = z.infer<typeof pointsTotalsSchema>;

export const pointsHistoryPageSchema = z
  .strictObject({
    entries: z.array(pointsEntrySchema).describe("The member's points entries, newest first."),
    nextCursor: z
      .string()
      .nullable()
      .describe("Pass as `cursor` for the next page; null when this is the last."),
  })
  .describe("A page of a member's points history.");
export type PointsHistoryPage = z.infer<typeof pointsHistoryPageSchema>;

export const sendBackTaskSchema = z
  .strictObject({ reason: sendBackReasonSchema })
  .describe("Why the task is sent back.");
export type SendBackTask = z.infer<typeof sendBackTaskSchema>;

export const pointsAdjustmentSchema = z
  .strictObject({
    amount: z
      .int()
      .min(-POINTS_ADJUSTMENT_MAX)
      .max(POINTS_ADJUSTMENT_MAX)
      .refine((amount) => amount !== 0, { message: "The amount can't be 0." })
      .describe("Points to add, or to take away when below 0: −1000 to 1000, not 0."),
    reason: pointsReasonSchema,
  })
  .describe("A change to a member's points by hand.");
export type PointsAdjustment = z.infer<typeof pointsAdjustmentSchema>;

/** How long before a timed task's due moment its reminder fires, in minutes (docs/tasks/decisions/0012-reminders-as-built.md). */
export const reminderMinutesBeforeChoices = [0, 5, 10, 15, 30, 60, 120, 180, 1440] as const;
export type ReminderMinutesBefore = (typeof reminderMinutesBeforeChoices)[number];

export const taskReminderSettingSchema = z
  .strictObject({
    dayTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .describe(
        "When a task with only a due date reminds, `HH:MM` on the due day in the member's own time zone.",
      ),
    minutesBefore: z
      .literal(reminderMinutesBeforeChoices)
      .describe(
        "How many minutes before a timed task's due moment it reminds: 0, 5, 10, 15, 30, 60, 120, 180 or 1440.",
      ),
  })
  .describe("The caller's one reminder setting for the tasks given to them.");
export type TaskReminderSetting = z.infer<typeof taskReminderSettingSchema>;

/** The setting a member who never changed it has: 08:00 on the due day, and 1 hour before. */
export const defaultTaskReminderSetting: TaskReminderSetting = {
  dayTime: "08:00",
  minutesBefore: 60,
};

const cursorSchema = z.string().max(200).describe("Where the page starts, from `nextCursor`.");
const taskParams = z.strictObject({ taskId: taskIdSchema });
const memberParams = z.strictObject({ memberId: memberIdSchema.describe("The member's id.") });
const rewardParams = z.strictObject({ rewardId: rewardIdSchema });
const purchaseParams = z.strictObject({ purchaseId: purchaseIdSchema });
const stepParams = z.strictObject({ taskId: taskIdSchema, stepId: checklistStepIdSchema });
const commentParams = z.strictObject({ taskId: taskIdSchema, commentId: commentIdSchema });

const taskNow = taskSchema.describe("The task as it is now.");

/** Shared and private tasks, giving and checklists (docs/tasks/spec.md), part 5.2's core. */
export const tasksRoutes = {
  listTasks: defineRoute({
    method: "get",
    path: "/api/v1/tasks",
    operationId: "listTasks",
    description:
      "Lists the tasks of a view the caller sees: My tasks, All or Completed; only Completed is paged.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: {
      query: z
        .strictObject({ view: taskViewSchema, cursor: cursorSchema.optional() })
        .describe("Which view, and which page of Completed."),
    },
    responses: { 200: taskPageSchema },
  }),
  createTask: defineRoute({
    method: "post",
    path: "/api/v1/tasks",
    operationId: "createTask",
    description:
      "Makes a task owned by the caller. Giving it to a member without view or edit on tasks, or a private task to anyone but the caller, is `assignee-not-allowed`.",
    module: TASKS_MODULE_KEY,
    access: "edit",
    request: { body: createTaskSchema },
    responses: { 201: taskSchema.describe("The task made.") },
  }),
  listTaskAssignees: defineRoute({
    method: "get",
    path: "/api/v1/tasks/assignees",
    operationId: "listTaskAssignees",
    description: "Lists the members a task may be given to: those with view or edit on tasks.",
    module: TASKS_MODULE_KEY,
    access: "view",
    responses: {
      200: z
        .strictObject({
          assignees: z.array(taskAssigneeSchema).describe("The members, by display name."),
        })
        .describe("The members a task may be given to."),
    },
  }),
  getTaskReminderSetting: defineRoute({
    method: "get",
    path: "/api/v1/tasks/reminder-setting",
    operationId: "getTaskReminderSetting",
    description:
      "Gives the caller's reminder setting for the tasks given to them; the defaults, 08:00 and 60 minutes, until they change it.",
    module: TASKS_MODULE_KEY,
    access: "view",
    responses: { 200: taskReminderSettingSchema },
  }),
  setTaskReminderSetting: defineRoute({
    method: "put",
    path: "/api/v1/tasks/reminder-setting",
    operationId: "setTaskReminderSetting",
    description:
      "Saves the caller's reminder setting and re-times the reminders of every open task given to them. Not audited.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { body: taskReminderSettingSchema },
    responses: { 200: taskReminderSettingSchema.describe("The setting as it is now.") },
  }),
  getTask: defineRoute({
    method: "get",
    path: "/api/v1/tasks/:taskId",
    operationId: "getTask",
    description: "Gives a task; another member's private task is `not-found`.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: taskParams },
    responses: { 200: taskSchema },
  }),
  changeTask: defineRoute({
    method: "patch",
    path: "/api/v1/tasks/:taskId",
    operationId: "changeTask",
    description:
      "Changes a task, or gives it by changing `assigneeId`. Giving it to a member without view or edit on tasks, a removed or an unknown one, or a private task at all, is `assignee-not-allowed`.",
    module: TASKS_MODULE_KEY,
    access: "edit",
    request: { params: taskParams, body: changeTaskSchema },
    responses: { 200: taskNow },
  }),
  deleteTask: defineRoute({
    method: "delete",
    path: "/api/v1/tasks/:taskId",
    operationId: "deleteTask",
    description:
      "Deletes a task; only its owner, a Parent or an admin may. Deleting the open copy of a recurring task alone makes its next copy, as if it was skipped.",
    module: TASKS_MODULE_KEY,
    access: "edit",
    request: {
      params: taskParams,
      query: z.strictObject({ scope: deleteScopeSchema.optional() }).describe("What to delete."),
    },
    responses: { 204: noContent("The task is deleted.") },
  }),
  shareTask: defineRoute({
    method: "put",
    path: "/api/v1/tasks/:taskId/shared",
    operationId: "shareTask",
    description:
      "Shares the caller's private task with everyone who sees tasks; a shared task stays as it is, and is never made private again.",
    module: TASKS_MODULE_KEY,
    access: "edit",
    request: { params: taskParams },
    responses: { 200: taskNow },
  }),
  markTaskDone: defineRoute({
    method: "put",
    path: "/api/v1/tasks/:taskId/done",
    operationId: "markTaskDone",
    description:
      "Marks a task done, whatever its steps. A task given to the caller or to anyone needs view; one given to another member needs edit. A Child's task with points, marked done by a Child, waits for approval; any other is done at once and its points are added. A done or waiting task stays as it is. A recurring task's next copy is made with it, unless another copy is open or the series is over.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: taskParams },
    responses: { 200: markTaskDoneResultSchema },
  }),
  undoTaskDone: defineRoute({
    method: "delete",
    path: "/api/v1/tasks/:taskId/done",
    operationId: "undoTaskDone",
    description:
      "Opens a done or waiting task again. Before approval the member who marked it done, or a Parent, may; once its points were added only a Parent may, and an `approval-undone` entry takes them back. An open task is `task-state-changed`. The next copy marking it done made is removed, unless someone changed it.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: taskParams },
    responses: { 200: undoTaskDoneResultSchema },
  }),
  tickChecklistStep: defineRoute({
    method: "put",
    path: "/api/v1/tasks/:taskId/checklist/:stepId/ticked",
    operationId: "tickChecklistStep",
    description:
      "Ticks a step. A task given to the caller needs view; any other task needs edit. A ticked step stays as it is.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: stepParams },
    responses: { 200: taskNow },
  }),
  untickChecklistStep: defineRoute({
    method: "delete",
    path: "/api/v1/tasks/:taskId/checklist/:stepId/ticked",
    operationId: "untickChecklistStep",
    description:
      "Unticks a step, by the same rules as ticking it. An unticked step stays as it is.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: stepParams },
    responses: { 200: taskNow },
  }),
  approveTask: defineRoute({
    method: "post",
    path: "/api/v1/tasks/:taskId/approve",
    operationId: "approveTask",
    description:
      "Approves a task waiting for approval: it is done, and a `task-approved` entry adds its points to the member who gets them. Only a Parent may; a task that isn't waiting is `task-state-changed`.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: taskParams },
    responses: { 200: taskNow },
  }),
  sendBackTask: defineRoute({
    method: "post",
    path: "/api/v1/tasks/:taskId/send-back",
    operationId: "sendBackTask",
    description:
      "Sends a task waiting for approval back, open again with the reason. Only a Parent may; a task that isn't waiting is `task-state-changed`. The next copy marking it done made is removed, unless someone changed it.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: taskParams, body: sendBackTaskSchema },
    responses: { 200: taskNow },
  }),
  listPointsTotals: defineRoute({
    method: "get",
    path: "/api/v1/tasks/points",
    operationId: "listPointsTotals",
    description:
      "Lists points totals: the caller's own for a Child, every member's who isn't removed for a Parent.",
    module: TASKS_MODULE_KEY,
    access: "view",
    responses: { 200: pointsTotalsSchema },
  }),
  getPointsHistory: defineRoute({
    method: "get",
    path: "/api/v1/tasks/points/:memberId/history",
    operationId: "getPointsHistory",
    description:
      "Lists a member's points entries, newest first, 30 a page. A Child sees only their own; a Parent sees every member's, a removed member's too.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: {
      params: memberParams,
      query: z
        .strictObject({ cursor: cursorSchema.optional() })
        .describe("Which page of the history."),
    },
    responses: { 200: pointsHistoryPageSchema },
  }),
  adjustPoints: defineRoute({
    method: "post",
    path: "/api/v1/tasks/points/:memberId/adjustments",
    operationId: "adjustPoints",
    description:
      "Adds points to a member's total, or takes them away, by hand with a reason. Only a Parent may, for a member who isn't removed.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: memberParams, body: pointsAdjustmentSchema },
    responses: { 201: pointsEntrySchema.describe("The entry the change made.") },
  }),
  listRewards: defineRoute({
    method: "get",
    path: "/api/v1/tasks/rewards",
    operationId: "listRewards",
    description:
      "Lists the family's active rewards, by name; a Parent's list has the switched-off ones too.",
    module: TASKS_MODULE_KEY,
    access: "view",
    responses: { 200: rewardListSchema },
  }),
  createReward: defineRoute({
    method: "post",
    path: "/api/v1/tasks/rewards",
    operationId: "createReward",
    description: "Makes a reward, active. Only a Parent may.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { body: createRewardSchema },
    responses: { 201: rewardSchema.describe("The new reward.") },
  }),
  changeReward: defineRoute({
    method: "patch",
    path: "/api/v1/tasks/rewards/:rewardId",
    operationId: "changeReward",
    description:
      "Changes a reward's name, description or cost, or switches it off or on. Only a Parent may; purchases already made keep the name and cost they had.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: rewardParams, body: changeRewardSchema },
    responses: { 200: rewardSchema.describe("The reward as it is now.") },
  }),
  deleteReward: defineRoute({
    method: "delete",
    path: "/api/v1/tasks/rewards/:rewardId",
    operationId: "deleteReward",
    description:
      "Deletes a reward. Only a Parent may. Its purchases stay, with their name and cost, and one still waiting may still be given or turned down.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: rewardParams },
    responses: { 204: noContent("The reward is deleted.") },
  }),
  buyReward: defineRoute({
    method: "post",
    path: "/api/v1/tasks/rewards/:rewardId/purchases",
    operationId: "buyReward",
    description:
      "Buys an active reward the caller can afford: its cost is taken from their total at once with a `reward-bought` entry. A Child's purchase waits for a Parent; a Parent's is given at once. A switched-off reward is `reward-switched-off`, and one costing more than the caller's total is `not-enough-points`.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: rewardParams },
    responses: { 201: purchaseSchema.describe("The purchase.") },
  }),
  listPurchases: defineRoute({
    method: "get",
    path: "/api/v1/tasks/purchases",
    operationId: "listPurchases",
    description:
      "Lists purchases, newest first: a Child's own, or every member's for a Parent. A removed member's waiting purchases are left out of `waiting`.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: {
      query: z
        .strictObject({
          status: purchaseStatusSchema.optional().describe("Only purchases in this status."),
        })
        .describe("Which purchases."),
    },
    responses: { 200: purchaseListSchema },
  }),
  givePurchase: defineRoute({
    method: "put",
    path: "/api/v1/tasks/purchases/:purchaseId/given",
    operationId: "givePurchase",
    description:
      "Marks a waiting purchase given. Only a Parent may; a purchase already given or turned down is `purchase-already-decided`.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: purchaseParams },
    responses: { 200: purchaseSchema.describe("The purchase as it is now.") },
  }),
  turnDownPurchase: defineRoute({
    method: "put",
    path: "/api/v1/tasks/purchases/:purchaseId/turned-down",
    operationId: "turnDownPurchase",
    description:
      "Turns a waiting purchase down: a `reward-refunded` entry gives its points back. Only a Parent may; a purchase already given or turned down is `purchase-already-decided`.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: purchaseParams },
    responses: { 200: purchaseSchema.describe("The purchase as it is now.") },
  }),
  listTaskComments: defineRoute({
    method: "get",
    path: "/api/v1/tasks/:taskId/comments",
    operationId: "listTaskComments",
    description:
      "Lists a task's comments, oldest first, all at once; another member's private task is `not-found`.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: taskParams },
    responses: { 200: taskCommentListSchema },
  }),
  addTaskComment: defineRoute({
    method: "post",
    path: "/api/v1/tasks/:taskId/comments",
    operationId: "addTaskComment",
    description:
      "Comments on a task the caller sees. Each member mentioned with `<@memberId>` who can see the task is notified, never the author; an id that isn't a member of the family is `unknown-mention`.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: taskParams, body: addCommentSchema },
    responses: { 201: taskCommentSchema.describe("The comment.") },
  }),
  deleteTaskComment: defineRoute({
    method: "delete",
    path: "/api/v1/tasks/:taskId/comments/:commentId",
    operationId: "deleteTaskComment",
    description:
      "Deletes a comment and withdraws its mentions' notifications. Only its author, a Parent or an admin may; comments can't be changed.",
    module: TASKS_MODULE_KEY,
    access: "view",
    request: { params: commentParams },
    responses: { 204: noContent("The comment is deleted.") },
  }),
} as const;
