import {
  problemTypes,
  tasksRoutes,
  type Task as TaskBody,
  type TaskAssignee,
  type TaskRepeat,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import { actorOf, type Actor } from "../../application/actor.ts";
import type { ListAssignees } from "../../application/assignees.ts";
import type { ChangeTask } from "../../application/change-task.ts";
import type { CreateTask } from "../../application/create-task.ts";
import type { DeleteTask } from "../../application/delete-task.ts";
import type { GetTask } from "../../application/get-task.ts";
import type { ListTasks } from "../../application/list-tasks.ts";
import type { MarkTaskDone } from "../../application/mark-task-done.ts";
import type { ShareTask } from "../../application/share-task.ts";
import type { TickChecklistStep } from "../../application/tick-checklist-step.ts";
import type { UndoTaskDone } from "../../application/undo-task-done.ts";
import type { UntickChecklistStep } from "../../application/untick-checklist-step.ts";
import type { Repeat } from "../../domain/series.ts";
import type { Task } from "../../domain/task.ts";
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
}

/** The module's eleven routes, each answered by its application service. */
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
      answeringProblems(() => {
        const { task } = services.markTaskDone.execute(actor(context), params.taskId);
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

function assigneeBody(member: Member): TaskAssignee {
  return { memberId: member.memberId, displayName: member.displayName };
}
