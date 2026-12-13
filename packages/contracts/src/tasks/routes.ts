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

/** A text enum, so a state waiting for approval can be added later (tasks 0003). */
export const taskStatuses = ["open", "done"] as const;
export const taskStatusSchema = z
  .enum(taskStatuses)
  .describe("Whether the task is still to do, `open`, or `done`.");
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const taskViews = ["mine", "all", "completed"] as const;
export const taskViewSchema = z
  .enum(taskViews)
  .describe(
    "Which tasks: `mine`, the open tasks given to the caller; `all`, every open task they see; `completed`, the done tasks they see, newest done first.",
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
    points: z.int().min(0).max(100).describe("The task's points; set by a Parent, later."),
    status: taskStatusSchema,
    doneBy: memberIdSchema
      .nullable()
      .describe("The member who marked the task done, or null while it is open."),
    doneAt: z.iso.datetime().nullable().describe("When it was marked done, or null."),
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

const cursorSchema = z.string().max(200).describe("Where the page starts, from `nextCursor`.");
const taskParams = z.strictObject({ taskId: taskIdSchema });
const stepParams = z.strictObject({ taskId: taskIdSchema, stepId: checklistStepIdSchema });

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
      "Marks a task done, whatever its steps. A task given to the caller or to anyone needs view; one given to another member needs edit. A done task stays as it is. A recurring task's next copy is made with it, unless another copy is open or the series is over.",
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
      "Opens a done task again; only the member who marked it done, or a Parent, may. An open task stays as it is. The next copy marking it done made is removed, unless someone changed it.",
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
} as const;
