import {
  mentionedMemberIds,
  problemTypes,
  reminderMinutesBeforeChoices,
  tasksRoutes,
  type ReminderMinutesBefore,
  type Task as TaskBody,
  type TaskAssignee,
  type TaskComment as TaskCommentBody,
  type TaskReminderSetting as TaskReminderSettingBody,
  type TaskRepeat,
} from "@nothomealone/contracts";
import { notForConnections } from "../../../../platform/http/access-guard.ts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import {
  moduleRoute,
  type ItemMadeThrough,
  type ItemsMadeThrough,
  type ModuleRoute,
} from "../../../../platform/modules/index.ts";
import { actorOf, type Actor, type Viewer } from "../../application/actor.ts";
import type { AddComment } from "../../application/add-comment.ts";
import type { ApproveTask } from "../../application/approve-task.ts";
import type { ListAssignees } from "../../application/assignees.ts";
import type { ChangeTask } from "../../application/change-task.ts";
import type { CreateTask } from "../../application/create-task.ts";
import type { DeleteComment } from "../../application/delete-comment.ts";
import type { DeleteTask } from "../../application/delete-task.ts";
import type { GetTask } from "../../application/get-task.ts";
import type { ListComments } from "../../application/list-comments.ts";
import type { ListTasks } from "../../application/list-tasks.ts";
import type { MarkTaskDone } from "../../application/mark-task-done.ts";
import type { PointsAdded } from "../../application/points-added.ts";
import type { GetReminderSetting, SetReminderSetting } from "../../application/reminder-setting.ts";
import type { SendBackTask } from "../../application/send-back-task.ts";
import type { ShareTask } from "../../application/share-task.ts";
import type { TickChecklistStep } from "../../application/tick-checklist-step.ts";
import type { UndoTaskDone } from "../../application/undo-task-done.ts";
import type { UntickChecklistStep } from "../../application/untick-checklist-step.ts";
import type { TaskComment } from "../../domain/comment.ts";
import type { Repeat } from "../../domain/series.ts";
import type { Task } from "../../domain/task.ts";
import { dayTimeOf, type TaskReminderSetting } from "../../domain/task-reminder-setting.ts";
import type { Member, Members } from "../../ports/members.ts";
import { answeringProblems } from "./problems.ts";

export interface TasksServices {
  readonly listTasks: ListTasks;
  readonly createTask: CreateTask;
  readonly listAssignees: ListAssignees;
  readonly getTask: GetTask;
  readonly changeTask: ChangeTask;
  readonly deleteTask: DeleteTask;
  readonly shareTask: ShareTask;
  readonly markTaskDone: MarkTaskDone;
  readonly undoTaskDone: UndoTaskDone;
  readonly tickChecklistStep: TickChecklistStep;
  readonly untickChecklistStep: UntickChecklistStep;
  readonly approveTask: ApproveTask;
  readonly sendBackTask: SendBackTask;
  readonly pointsAdded: PointsAdded;
  /** Which connection each task was added and last changed through. */
  readonly madeThrough: Pick<ItemsMadeThrough, "of">;
  readonly listComments: ListComments;
  readonly addComment: AddComment;
  readonly deleteComment: DeleteComment;
  readonly getReminderSetting: GetReminderSetting;
  readonly setReminderSetting: SetReminderSetting;
}

/** The module's eighteen routes, each answered by its application service. */
export function tasksRouteHandlers(
  services: TasksServices,
  members: Pick<Members, "permissionOf">,
): ModuleRoute[] {
  const actor = (context: RequestContext): Actor => actorOf(callerOf(context), members);
  // Each task with the points it added and what it was made through, read for all of them at once.
  const bodiesOf = (context: RequestContext, tasks: readonly Task[]): TaskBody[] => {
    const addedBy = services.pointsAdded.of(context.familyId, tasks);
    const madeThrough = services.madeThrough.of(tasks.map((task) => task.id));
    return tasks.map((task) => taskBody(task, addedBy(task), madeThrough.get(task.id)));
  };
  const bodyOf = (context: RequestContext, task: Task): TaskBody => {
    const addedBy = services.pointsAdded.of(context.familyId, [task]);
    return taskBody(task, addedBy(task), services.madeThrough.of([task.id]).get(task.id));
  };
  return [
    moduleRoute(tasksRoutes.listTasks, async ({ query }, context) =>
      answeringProblems(() => {
        const page =
          query.view === "mine"
            ? services.listTasks.givenTo(memberOf(context))
            : services.listTasks.execute(viewerOf(context), query.view, query.cursor);
        return {
          status: 200,
          body: { tasks: bodiesOf(context, page.tasks), nextCursor: page.nextCursor },
        };
      }),
    ),
    moduleRoute(tasksRoutes.createTask, async ({ body }, context) =>
      answeringProblems(async () => ({
        status: 201,
        body: bodyOf(context, await services.createTask.execute(actor(context), body)),
      })),
    ),
    moduleRoute(tasksRoutes.getTaskReminderSetting, async (_input, context) =>
      answeringProblems(() => ({
        status: 200,
        body: reminderSettingBody(services.getReminderSetting.execute(actor(context))),
      })),
    ),
    moduleRoute(tasksRoutes.setTaskReminderSetting, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: reminderSettingBody(
          services.setReminderSetting.execute(actor(context), body.dayTime, body.minutesBefore),
        ),
      })),
    ),
    moduleRoute(tasksRoutes.listTaskAssignees, async () =>
      answeringProblems(() => ({
        status: 200,
        body: { assignees: services.listAssignees.execute().map(assigneeBody) },
      })),
    ),
    moduleRoute(tasksRoutes.getTask, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: bodyOf(context, services.getTask.execute(viewerOf(context), params.taskId)),
      })),
    ),
    moduleRoute(tasksRoutes.changeTask, async ({ params, body }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: bodyOf(
          context,
          await services.changeTask.execute(actor(context), params.taskId, body),
        ),
      })),
    ),
    moduleRoute(tasksRoutes.deleteTask, async ({ params, query }, context) =>
      answeringProblems(() => {
        services.deleteTask.execute(actor(context), params.taskId, query.scope);
        return { status: 204 };
      }),
    ),
    moduleRoute(tasksRoutes.shareTask, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: bodyOf(context, services.shareTask.execute(actor(context), params.taskId)),
      })),
    ),
    moduleRoute(tasksRoutes.markTaskDone, async ({ params }, context) =>
      answeringProblems(async () => {
        const { task } = await services.markTaskDone.execute(actor(context), params.taskId);
        return { status: 200, body: { ...bodyOf(context, task), nextTaskId: task.nextCopyId } };
      }),
    ),
    moduleRoute(tasksRoutes.undoTaskDone, async ({ params }, context) =>
      answeringProblems(() => {
        const { task, nextCopy } = services.undoTaskDone.execute(actor(context), params.taskId);
        return { status: 200, body: { ...bodyOf(context, task), nextTask: nextCopy } };
      }),
    ),
    moduleRoute(tasksRoutes.tickChecklistStep, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: bodyOf(
          context,
          services.tickChecklistStep.execute(actor(context), params.taskId, params.stepId),
        ),
      })),
    ),
    moduleRoute(tasksRoutes.untickChecklistStep, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: bodyOf(
          context,
          services.untickChecklistStep.execute(actor(context), params.taskId, params.stepId),
        ),
      })),
    ),
    moduleRoute(tasksRoutes.approveTask, async ({ params }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: bodyOf(context, await services.approveTask.execute(actor(context), params.taskId)),
      })),
    ),
    moduleRoute(tasksRoutes.sendBackTask, async ({ params, body }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: bodyOf(
          context,
          await services.sendBackTask.execute(actor(context), params.taskId, body.reason),
        ),
      })),
    ),
    moduleRoute(tasksRoutes.listTaskComments, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          comments: services.listComments.execute(actor(context), params.taskId).map(commentBody),
        },
      })),
    ),
    moduleRoute(tasksRoutes.addTaskComment, async ({ params, body }, context) =>
      answeringProblems(async () => ({
        status: 201,
        body: commentBody(
          await services.addComment.execute(
            actor(context),
            params.taskId,
            body.body,
            mentionedMemberIds(body.body),
          ),
        ),
      })),
    ),
    moduleRoute(tasksRoutes.deleteTaskComment, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteComment.execute(actor(context), params.taskId, params.commentId);
        return { status: 204 };
      }),
    ),
  ];
}

/**
 * The signed-in member a module route answers. The module guard refuses a signed-out caller before
 * any handler runs; the check stays so a mistake there fails closed.
 */
function callerOf(context: RequestContext): Omit<Actor, "permission"> {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId, role, isAdmin } = context.caller;
  return { familyId, memberId, role, isAdmin };
}

/** The member, for what only a member has; an integration session is refused. */
function memberOf(context: RequestContext): Omit<Actor, "permission"> {
  if (context.connection !== null) throw notForConnections();
  return callerOf(context);
}

/** Who a route open to connections answers: the member, or the integration session. */
function viewerOf(context: RequestContext): Viewer {
  if (context.connection === null) return callerOf(context);
  return { familyId: context.connection.familyId, memberId: null };
}

/**
 * The member or connection that made the task: `ownerId` can't become null in `v1`, so a
 * connection's id stands in it (docs/integrations/api.md#made-through-in-answers).
 */
function ownerIdOf(task: Task): string {
  const ownerId = task.ownerId ?? task.ownerConnectionId;
  if (ownerId === null) throw new Error(`The task ${task.id} has no owner`);
  return ownerId;
}

function taskBody(
  task: Task,
  pointsAdded: number,
  madeThrough: ItemMadeThrough | undefined,
): TaskBody {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    category: task.category,
    priority: task.priority,
    assigneeId: task.assigneeId,
    private: task.private,
    ownerId: ownerIdOf(task),
    dueDate: task.dueDate,
    dueTime: task.dueTime,
    points: task.points,
    status: task.status,
    doneBy: task.done?.by ?? null,
    doneAt: task.done?.at.toISOString() ?? null,
    pointsMemberId: task.pointsMemberId,
    pointsAdded,
    approvedBy: task.approval?.by ?? null,
    approvedAt: task.approval?.at.toISOString() ?? null,
    sentBack:
      task.sentBack === null
        ? null
        : {
            by: task.sentBack.by,
            at: task.sentBack.at.toISOString(),
            reason: task.sentBack.reason,
          },
    createdAt: task.createdAt.toISOString(),
    checklist: task.checklist.map((step) => ({
      id: step.id,
      text: step.text,
      ticked: step.ticked,
    })),
    repeat: task.repeat === null ? null : repeatBody(task.repeat),
    seriesId: task.seriesId,
    ...madeThrough,
  };
}

function commentBody(comment: TaskComment): TaskCommentBody {
  return {
    id: comment.id,
    taskId: comment.taskId,
    authorId: comment.authorId,
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
  };
}

function repeatBody(repeat: Repeat): TaskRepeat {
  switch (repeat.unit) {
    case "day":
    case "year":
      return { unit: repeat.unit, interval: repeat.interval, ends: repeat.ends };
    case "week":
      return {
        unit: "week",
        interval: repeat.interval,
        weekdays: [...repeat.weekdays],
        ends: repeat.ends,
      };
  }
  return {
    unit: "month",
    interval: repeat.interval,
    dayOfMonth: repeat.dayOfMonth,
    ends: repeat.ends,
  };
}

function reminderSettingBody(setting: TaskReminderSetting): TaskReminderSettingBody {
  return { dayTime: dayTimeOf(setting), minutesBefore: minutesBeforeChoiceOf(setting) };
}

/** The domain and the repository accept only the contract's choices, so a miss is a bug. */
function minutesBeforeChoiceOf(setting: TaskReminderSetting): ReminderMinutesBefore {
  const choice = reminderMinutesBeforeChoices.find((minutes) => minutes === setting.minutesBefore);
  if (choice === undefined) {
    throw new Error(`${setting.minutesBefore} isn't one of the minutes-before choices`);
  }
  return choice;
}

function assigneeBody(member: Member): TaskAssignee {
  return { memberId: member.memberId, displayName: member.displayName };
}
