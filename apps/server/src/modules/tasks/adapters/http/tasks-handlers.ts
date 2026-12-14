import {
  mentionedMemberIds,
  problemTypes,
  reminderMinutesBeforeChoices,
  tasksRoutes,
  type PointsEntry as PointsEntryBody,
  type ReminderMinutesBefore,
  type Purchase as PurchaseBody,
  type Reward as RewardBody,
  type Task as TaskBody,
  type TaskAssignee,
  type TaskComment as TaskCommentBody,
  type TaskReminderSetting as TaskReminderSettingBody,
  type TaskRepeat,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import { actorOf, type Actor } from "../../application/actor.ts";
import type { AddComment } from "../../application/add-comment.ts";
import type { AdjustPoints } from "../../application/adjust-points.ts";
import type { ApproveTask } from "../../application/approve-task.ts";
import type { ListAssignees } from "../../application/assignees.ts";
import type { BuyReward } from "../../application/buy-reward.ts";
import type { ChangeReward } from "../../application/change-reward.ts";
import type { ChangeTask } from "../../application/change-task.ts";
import type { CreateReward } from "../../application/create-reward.ts";
import type { CreateTask } from "../../application/create-task.ts";
import type { DeleteComment } from "../../application/delete-comment.ts";
import type { DeleteReward } from "../../application/delete-reward.ts";
import type { DeleteTask } from "../../application/delete-task.ts";
import type { GetPointsHistory } from "../../application/get-points-history.ts";
import type { GetTask } from "../../application/get-task.ts";
import type { GivePurchase } from "../../application/give-purchase.ts";
import type { ListComments } from "../../application/list-comments.ts";
import type { ListPointsTotals } from "../../application/list-points-totals.ts";
import type { ListPurchases } from "../../application/list-purchases.ts";
import type { ListRewards } from "../../application/list-rewards.ts";
import type { ListTasks } from "../../application/list-tasks.ts";
import type { MarkTaskDone } from "../../application/mark-task-done.ts";
import type { GetReminderSetting, SetReminderSetting } from "../../application/reminder-setting.ts";
import type { SendBackTask } from "../../application/send-back-task.ts";
import type { ShareTask } from "../../application/share-task.ts";
import type { TickChecklistStep } from "../../application/tick-checklist-step.ts";
import type { TurnDownPurchase } from "../../application/turn-down-purchase.ts";
import type { UndoTaskDone } from "../../application/undo-task-done.ts";
import type { UntickChecklistStep } from "../../application/untick-checklist-step.ts";
import type { TaskComment } from "../../domain/comment.ts";
import type { PointsEntry } from "../../domain/points.ts";
import type { Purchase } from "../../domain/reward-purchase.ts";
import type { Reward } from "../../domain/reward.ts";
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
  readonly listPointsTotals: ListPointsTotals;
  readonly getPointsHistory: GetPointsHistory;
  readonly adjustPoints: AdjustPoints;
  readonly listRewards: ListRewards;
  readonly createReward: CreateReward;
  readonly changeReward: ChangeReward;
  readonly deleteReward: DeleteReward;
  readonly buyReward: BuyReward;
  readonly listPurchases: ListPurchases;
  readonly givePurchase: GivePurchase;
  readonly turnDownPurchase: TurnDownPurchase;
  readonly listComments: ListComments;
  readonly addComment: AddComment;
  readonly deleteComment: DeleteComment;
  readonly getReminderSetting: GetReminderSetting;
  readonly setReminderSetting: SetReminderSetting;
}

/** The module's twenty-nine routes, each answered by its application service. */
export function tasksRouteHandlers(
  services: TasksServices,
  members: Pick<Members, "permissionOf">,
): ModuleRoute[] {
  const actor = (context: RequestContext): Actor => actorOf(callerOf(context), members);
  return [
    moduleRoute(tasksRoutes.listTasks, async ({ query }, context) =>
      answeringProblems(() => {
        const page = services.listTasks.execute(actor(context), query.view, query.cursor);
        return {
          status: 200,
          body: { tasks: page.tasks.map(taskBody), nextCursor: page.nextCursor },
        };
      }),
    ),
    moduleRoute(tasksRoutes.createTask, async ({ body }, context) =>
      answeringProblems(async () => ({
        status: 201,
        body: taskBody(await services.createTask.execute(actor(context), body)),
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
        body: taskBody(services.getTask.execute(actor(context), params.taskId)),
      })),
    ),
    moduleRoute(tasksRoutes.changeTask, async ({ params, body }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: taskBody(await services.changeTask.execute(actor(context), params.taskId, body)),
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
        body: taskBody(services.shareTask.execute(actor(context), params.taskId)),
      })),
    ),
    moduleRoute(tasksRoutes.markTaskDone, async ({ params }, context) =>
      answeringProblems(async () => {
        const { task } = await services.markTaskDone.execute(actor(context), params.taskId);
        return { status: 200, body: { ...taskBody(task), nextTaskId: task.nextCopyId } };
      }),
    ),
    moduleRoute(tasksRoutes.undoTaskDone, async ({ params }, context) =>
      answeringProblems(() => {
        const { task, nextCopy } = services.undoTaskDone.execute(actor(context), params.taskId);
        return { status: 200, body: { ...taskBody(task), nextTask: nextCopy } };
      }),
    ),
    moduleRoute(tasksRoutes.tickChecklistStep, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: taskBody(
          services.tickChecklistStep.execute(actor(context), params.taskId, params.stepId),
        ),
      })),
    ),
    moduleRoute(tasksRoutes.untickChecklistStep, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: taskBody(
          services.untickChecklistStep.execute(actor(context), params.taskId, params.stepId),
        ),
      })),
    ),
    moduleRoute(tasksRoutes.approveTask, async ({ params }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: taskBody(await services.approveTask.execute(actor(context), params.taskId)),
      })),
    ),
    moduleRoute(tasksRoutes.sendBackTask, async ({ params, body }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: taskBody(
          await services.sendBackTask.execute(actor(context), params.taskId, body.reason),
        ),
      })),
    ),
    moduleRoute(tasksRoutes.listPointsTotals, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { totals: services.listPointsTotals.execute(actor(context)) },
      })),
    ),
    moduleRoute(tasksRoutes.getPointsHistory, async ({ params, query }, context) =>
      answeringProblems(() => {
        const page = services.getPointsHistory.execute(
          actor(context),
          params.memberId,
          query.cursor,
        );
        return {
          status: 200,
          body: { entries: page.entries.map(pointsEntryBody), nextCursor: page.nextCursor },
        };
      }),
    ),
    moduleRoute(tasksRoutes.adjustPoints, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: pointsEntryBody(services.adjustPoints.execute(actor(context), params.memberId, body)),
      })),
    ),
    moduleRoute(tasksRoutes.listRewards, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { rewards: services.listRewards.execute(actor(context)).map(rewardBody) },
      })),
    ),
    moduleRoute(tasksRoutes.createReward, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: rewardBody(services.createReward.execute(actor(context), body)),
      })),
    ),
    moduleRoute(tasksRoutes.changeReward, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: rewardBody(services.changeReward.execute(actor(context), params.rewardId, body)),
      })),
    ),
    moduleRoute(tasksRoutes.deleteReward, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteReward.execute(actor(context), params.rewardId);
        return { status: 204 };
      }),
    ),
    moduleRoute(tasksRoutes.buyReward, async ({ params }, context) =>
      answeringProblems(async () => ({
        status: 201,
        body: purchaseBody(await services.buyReward.execute(actor(context), params.rewardId)),
      })),
    ),
    moduleRoute(tasksRoutes.listPurchases, async ({ query }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          purchases: services.listPurchases.execute(actor(context), query.status).map(purchaseBody),
        },
      })),
    ),
    moduleRoute(tasksRoutes.givePurchase, async ({ params }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: purchaseBody(await services.givePurchase.execute(actor(context), params.purchaseId)),
      })),
    ),
    moduleRoute(tasksRoutes.turnDownPurchase, async ({ params }, context) =>
      answeringProblems(async () => ({
        status: 200,
        body: purchaseBody(
          await services.turnDownPurchase.execute(actor(context), params.purchaseId),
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

function taskBody(task: Task): TaskBody {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    category: task.category,
    priority: task.priority,
    assigneeId: task.assigneeId,
    private: task.private,
    ownerId: task.ownerId,
    dueDate: task.dueDate,
    dueTime: task.dueTime,
    points: task.points,
    status: task.status,
    doneBy: task.done?.by ?? null,
    doneAt: task.done?.at.toISOString() ?? null,
    pointsMemberId: task.pointsMemberId,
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
  };
}

/** An entry as the contract has it: a field the entry lacks is left out, not null. */
function pointsEntryBody(entry: PointsEntry): PointsEntryBody {
  return {
    id: entry.id,
    memberId: entry.memberId,
    kind: entry.kind,
    amount: entry.amount,
    ...(entry.reason === null ? {} : { reason: entry.reason }),
    ...(entry.taskId === null ? {} : { taskId: entry.taskId }),
    ...(entry.taskTitle === null ? {} : { taskTitle: entry.taskTitle }),
    ...(entry.purchaseId === null ? {} : { purchaseId: entry.purchaseId }),
    ...(entry.rewardName === null ? {} : { rewardName: entry.rewardName }),
    byMemberId: entry.byMemberId,
    createdAt: entry.createdAt.toISOString(),
  };
}

function rewardBody(reward: Reward): RewardBody {
  return {
    id: reward.id,
    name: reward.name,
    description: reward.description,
    cost: reward.cost,
    active: reward.active,
    createdBy: reward.createdBy,
    createdAt: reward.createdAt.toISOString(),
  };
}

/** A purchase as the contract has it: a field the purchase lacks is left out, not null. */
function purchaseBody(purchase: Purchase): PurchaseBody {
  return {
    id: purchase.id,
    ...(purchase.rewardId === null ? {} : { rewardId: purchase.rewardId }),
    rewardName: purchase.rewardName,
    points: purchase.points,
    memberId: purchase.memberId,
    status: purchase.status,
    boughtAt: purchase.boughtAt.toISOString(),
    ...(purchase.decision === null
      ? {}
      : { decidedBy: purchase.decision.by, decidedAt: purchase.decision.at.toISOString() }),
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
