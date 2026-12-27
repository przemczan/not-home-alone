import { isDeepStrictEqual } from "node:util";
import {
  CHECKLIST_MAX_STEPS,
  checklistStepTextSchema,
  dueDateSchema,
  dueTimeSchema,
  problemTypes,
  taskCategorySchema,
  taskDescriptionSchema,
  taskIdSchema,
  taskPrioritySchema,
  taskStatusSchema,
  taskTitleSchema,
} from "@nothomealone/contracts";
import { z } from "zod";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import {
  assistantAction,
  oldAndNew,
  type AssistantContext,
  type ItemsMadeThrough,
  type ModuleAssistantActions,
  type WrittenBy,
} from "../../../../platform/modules/index.ts";
import { actorOf, type Actor } from "../../application/actor.ts";
import type { ChangeTask } from "../../application/change-task.ts";
import type { CreateTask } from "../../application/create-task.ts";
import type { GetTask } from "../../application/get-task.ts";
import type { ListTasks } from "../../application/list-tasks.ts";
import type { MarkTaskDone } from "../../application/mark-task-done.ts";
import { writerOf } from "../../application/task-writer.ts";
import { TaskNotFound } from "../../domain/errors.ts";
import { taskPath } from "../../domain/task-path.ts";
import type { Task } from "../../domain/task.ts";
import type { Members } from "../../ports/members.ts";
import type { CompletedFilter } from "../../ports/task-repository.ts";
import { answeringProblems } from "../http/problems.ts";

export interface TaskAssistantServices {
  readonly listTasks: ListTasks;
  readonly createTask: CreateTask;
  readonly getTask: GetTask;
  readonly changeTask: ChangeTask;
  readonly markTaskDone: MarkTaskDone;
  readonly madeThrough: Pick<ItemsMadeThrough, "of">;
  readonly members: Pick<Members, "permissionOf">;
}

const ANYONE = "anyone";
const givenToSchema = z.union([z.literal(ANYONE), z.uuid()]);
const stepsSchema = z.array(checklistStepTextSchema).min(1).max(CHECKLIST_MAX_STEPS);

/** What assistants may do with tasks (docs/integrations/assistants.md#actions). */
export function taskAssistantActions(services: TaskAssistantServices): ModuleAssistantActions {
  const actorIn = ({ familyId, member }: AssistantContext): Actor =>
    actorOf({ familyId, ...member }, services.members);

  return {
    actions: [
      assistantAction({
        name: "list_tasks",
        title: "List tasks",
        description:
          "The family's tasks: those not done yet by due date, or the done ones, newest first. A due date's limits leave out tasks without one.",
        input: z.strictObject({
          status: taskStatusSchema
            .optional()
            .describe("Left out: open tasks and those waiting for a Parent's approval."),
          givenTo: givenToSchema
            .optional()
            .describe('Only tasks given to this member, by id, or to "anyone".'),
          dueFrom: dueDateSchema.optional().describe("Only tasks due on this day or later."),
          dueTo: dueDateSchema.optional().describe("Only tasks due on this day or earlier."),
        }),
        needs: "view",
        effect: "reads",
        run: (context, { status, givenTo, dueFrom, dueTo }) => {
          const isAsked = (task: Task): boolean =>
            (status === undefined || task.status === status) &&
            (givenTo === undefined || givenToOf(task) === givenTo) &&
            (dueFrom === undefined || (task.dueDate !== null && task.dueDate >= dueFrom)) &&
            (dueTo === undefined || (task.dueDate !== null && task.dueDate <= dueTo));
          const actor = actorIn(context);
          const listed =
            status === "done"
              ? doneTasks(
                  services.listTasks,
                  actor,
                  { assigneeId: assigneeOf(givenTo), dueFrom, dueTo },
                  context.itemsNeeded,
                )
              : services.listTasks.execute(actor, "all").tasks.filter(isAsked);
          const madeThrough = services.madeThrough.of(listed.map(({ id }) => id));
          return {
            items: listed.map((task) => ({
              ...summaryOf(context, task),
              ...context.writtenBy(writerOf(task, madeThrough.get(task.id))),
            })),
          };
        },
      }),
      assistantAction({
        name: "add_task",
        title: "Add a task",
        description:
          "Adds a task, which the family sees unless it is private. It is for anyone unless given to a member.",
        input: z.strictObject({
          title: taskTitleSchema,
          description: taskDescriptionSchema.optional(),
          category: taskCategorySchema.optional(),
          priority: taskPrioritySchema.optional(),
          givenTo: givenToSchema
            .optional()
            .describe(
              'The member it is given to, by id, or "anyone", the default. Left out for a private task, which is the member\'s own.',
            ),
          private: z
            .boolean()
            .optional()
            .describe("Whether only the member sees it. Only when they ask for that."),
          dueDate: dueDateSchema.optional(),
          dueTime: dueTimeSchema.optional(),
          steps: stepsSchema.optional().describe("The checklist's steps, in order."),
        }),
        needs: "edit",
        effect: "adds",
        run: (context, { givenTo, steps, ...details }) =>
          answeringProblems(async () => {
            const task = await services.createTask.execute(actorIn(context), {
              ...details,
              assigneeId: assigneeOf(givenTo),
              checklist: steps?.map((text) => ({ text })),
            });
            return { fields: { id: task.id, link: context.link(taskPath(task.id)) } };
          }),
      }),
      assistantAction({
        name: "change_task",
        title: "Change a task",
        description:
          "Changes an open task: only the fields given, whose old values it answers beside the new. Steps are added after those it has.",
        input: z.strictObject({
          id: taskIdSchema,
          title: taskTitleSchema.optional(),
          description: taskDescriptionSchema.min(1).optional().describe("Replaces the text."),
          category: taskCategorySchema.optional(),
          priority: taskPrioritySchema.optional(),
          givenTo: givenToSchema
            .optional()
            .describe('The member it is given to, by id, or "anyone".'),
          dueDate: dueDateSchema
            .nullable()
            .optional()
            .describe("The day it is due, `YYYY-MM-DD`; null for none, which clears the time too."),
          dueTime: dueTimeSchema
            .nullable()
            .optional()
            .describe("The time it is due, `HH:MM`, or null for none; needs a due date."),
          addSteps: stepsSchema
            .optional()
            .describe(
              "Steps to add at the end of the checklist; those it ends with already aren't added again.",
            ),
        }),
        needs: "edit",
        effect: "changes",
        run: (context, { id, givenTo, addSteps: askedSteps, ...fields }) =>
          answeringProblems(async () => {
            const actor = actorIn(context);
            const before = services.getTask.execute(actor, id);
            if (before.status !== "open") {
              throw new HttpProblem(409, problemTypes.taskStateChanged, {
                detail: "Only an open task can be changed.",
              });
            }
            const writtenBy = writtenByOf(services, context, before);
            const addSteps = askedSteps === undefined ? undefined : stepsToAdd(before, askedSteps);
            const after = await services.changeTask.execute(actor, id, {
              ...fields,
              assigneeId: assigneeOf(givenTo),
              checklist:
                addSteps === undefined || addSteps.length === 0
                  ? undefined
                  : [
                      ...before.checklist.map((step) => ({ id: step.id, text: step.text })),
                      ...addSteps.map((text) => ({ text })),
                    ],
            });
            return {
              fields: {
                id,
                link: context.link(taskPath(id)),
                changed: oldAndNew(changeableOf(before), changeableOf(after)),
                ...(addSteps === undefined ? {} : { addedSteps: addSteps.length }),
                ...writtenBy,
              },
            };
          }),
      }),
      assistantAction({
        name: "mark_task_done",
        title: "Mark a task done",
        description:
          "Marks done a task given to the member or to anyone. A Child's task with points may then wait for a Parent's approval, as the status says.",
        input: z.strictObject({ id: taskIdSchema }),
        needs: "view",
        effect: "completes",
        run: (context, { id }) =>
          answeringProblems(async () => {
            const actor = actorIn(context);
            const { assigneeId } = services.getTask.execute(actor, id);
            // The app lets an editor mark another member's task done; an assistant doesn't.
            if (assigneeId !== null && assigneeId !== actor.memberId) {
              throw new HttpProblem(403, problemTypes.forbidden, {
                detail: "The task is given to another member.",
              });
            }
            const { task } = await services.markTaskDone.execute(actor, id);
            return {
              fields: { id, status: task.status, link: context.link(taskPath(id)) },
            };
          }),
      }),
    ],
    readers: {
      task: (context, taskId) => {
        const task = seenTask(services.getTask, actorIn(context), taskId);
        if (task === undefined) return undefined;
        const { points, done, repeat, checklist, sentBack, description } = task;
        return {
          fields: {
            ...summaryOf(context, task),
            ...(points > 0 ? { points } : {}),
            ...(done === null ? {} : { doneBy: done.by }),
            ...(repeat === null ? {} : { repeat }),
            ...(checklist.length === 0
              ? {}
              : { steps: checklist.map(({ text, ticked }) => ({ text, ticked })) }),
            ...(sentBack === null
              ? {}
              : {
                  sentBack: {
                    reason: sentBack.reason,
                    ...context.writtenBy({ kind: "member", memberId: sentBack.by }),
                  },
                }),
            ...writtenByOf(services, context, task),
          },
          ...(description === "" ? {} : { text: description }),
        };
      },
    },
  };
}

/** The newest done tasks that are asked for, up to `limit`. */
function doneTasks(
  listTasks: ListTasks,
  actor: Actor,
  filter: CompletedFilter,
  limit: number,
): readonly Task[] {
  const found: Task[] = [];
  let cursor: string | undefined;
  do {
    const page = listTasks.completed(actor, cursor, filter);
    found.push(...page.tasks);
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined && found.length < limit);
  return found;
}

/** None when the checklist ends with them already: a client sends a call again when it breaks. */
function stepsToAdd({ checklist }: Task, asked: readonly string[]): readonly string[] {
  const last = checklist.slice(-asked.length).map(({ text }) => text);
  return isDeepStrictEqual(last, [...asked]) ? [] : asked;
}

function seenTask(getTask: GetTask, actor: Actor, taskId: string): Task | undefined {
  try {
    return getTask.execute(actor, taskId);
  } catch (error) {
    if (error instanceof TaskNotFound) return undefined;
    throw error;
  }
}

function writtenByOf(
  { madeThrough }: Pick<TaskAssistantServices, "madeThrough">,
  context: AssistantContext,
  task: Task,
): WrittenBy {
  return context.writtenBy(writerOf(task, madeThrough.of([task.id]).get(task.id)));
}

function summaryOf(context: AssistantContext, task: Task): Record<string, unknown> {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    category: task.category,
    priority: task.priority,
    givenTo: givenToOf(task),
    ...(task.dueDate === null ? {} : { dueDate: task.dueDate }),
    ...(task.dueTime === null ? {} : { dueTime: task.dueTime }),
    ...(task.done === null ? {} : { doneAt: task.done.at.toISOString() }),
    ...(task.private ? { private: true } : {}),
    ...(task.repeat === null ? {} : { repeats: true }),
    link: context.link(taskPath(task.id)),
  };
}

function changeableOf(task: Task): Record<string, unknown> {
  const { title, description, category, priority, dueDate, dueTime } = task;
  return { title, description, category, priority, givenTo: givenToOf(task), dueDate, dueTime };
}

function givenToOf({ assigneeId }: Task): string {
  return assigneeId ?? ANYONE;
}

function assigneeOf(givenTo: string | undefined): string | null | undefined {
  return givenTo === ANYONE ? null : givenTo;
}
