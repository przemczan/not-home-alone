import { TASKS_MODULE_KEY, tasksEvents } from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { tasksRouteHandlers } from "./adapters/http/tasks-handlers.ts";
import { LiveTaskChanges } from "./adapters/live-updates/live-task-changes.ts";
import {
  PlatformTaskNotifications,
  TASK_GIVEN,
} from "./adapters/notifications/task-given-notifications.ts";
import {
  deleteMemberPrivateTasks,
  deleteTasksData,
  SqliteTaskRepository,
} from "./adapters/sqlite/sqlite-task-repository.ts";
import { SqliteSeriesRepository } from "./adapters/sqlite/sqlite-series-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { ListAssignees } from "./application/assignees.ts";
import { ChangeTask } from "./application/change-task.ts";
import { CreateTask } from "./application/create-task.ts";
import { DeleteTask } from "./application/delete-task.ts";
import { GetTask } from "./application/get-task.ts";
import { ListTasks } from "./application/list-tasks.ts";
import { MarkTaskDone } from "./application/mark-task-done.ts";
import { ShareTask } from "./application/share-task.ts";
import { TickChecklistStep } from "./application/tick-checklist-step.ts";
import { UndoTaskDone } from "./application/undo-task-done.ts";
import { UntickChecklistStep } from "./application/untick-checklist-step.ts";
import { todayIn } from "./domain/today.ts";
import type { FamilyCalendar } from "./ports/family-calendar.ts";
import type { Members } from "./ports/members.ts";

/**
 * The composition root of tasks: shared and private tasks, giving them, their checklists and
 * recurring tasks (docs/tasks/spec.md).
 */
export function createTasksModule(platform: ModulePlatform): ModuleDefinition {
  const tasks = new SqliteTaskRepository(platform.database.db);
  const members: Members = {
    find: (memberId) => platform.members.find(memberId),
    list: () => platform.members.list(),
    permissionOf: (member) => platform.members.permissionFor(member, TASKS_MODULE_KEY),
  };
  // Read on the connection the repositories share, so inside a change's transaction.
  const calendar: FamilyCalendar = {
    today: () => todayIn(platform.timeZones.family(platform.database.db), platform.clock.now()),
  };
  const writing = {
    tasks,
    series: new SqliteSeriesRepository(platform.database.db),
    transactions: new SqliteTransactionRunner(platform.database.sqlite),
    changes: new LiveTaskChanges(platform.liveEvents),
    notifications: new PlatformTaskNotifications(platform.notifications, platform.members),
    members,
    clock: platform.clock,
    calendar,
  };

  return {
    key: TASKS_MODULE_KEY,
    nameKey: "name",
    // docs/accounts-and-access/decisions/0017-role-defaults-per-module.md: a Parent edits tasks, a
    // Child does their own with view.
    roleDefaults: { parent: "edit", child: "view" },
    routes: tasksRouteHandlers(
      {
        listTasks: new ListTasks(tasks),
        createTask: new CreateTask(writing),
        listAssignees: new ListAssignees(members),
        getTask: new GetTask(tasks),
        changeTask: new ChangeTask(writing),
        deleteTask: new DeleteTask(writing),
        shareTask: new ShareTask(writing),
        markTaskDone: new MarkTaskDone(writing),
        undoTaskDone: new UndoTaskDone(writing),
        tickChecklistStep: new TickChecklistStep(writing),
        untickChecklistStep: new UntickChecklistStep(writing),
      },
      members,
    ),
    eventTypes: tasksEvents,
    notificationTypes: [
      {
        name: TASK_GIVEN,
        titleKey: "notifications.taskGiven.title",
        bodyKey: "notifications.taskGiven.body",
        settingsLabelKey: "notifications.taskGiven.settingsLabel",
        audience: "members",
        // A private task is its owner's alone, even once it was given to them.
        itemVisibleTo: (taskId, member) => tasks.visibleTo(taskId, member.memberId),
      },
    ],
    // A removed member's private tasks go with their steps and series; their shared tasks stay, still given
    // to them and naming them, shown as removed (docs/modules/decisions/0012-removed-member-handler.md).
    // Those rows keep pointing at the member, so removal keeps the member's row, marked removed.
    memberRemoved: ({ tx, familyId, memberId }) => {
      deleteMemberPrivateTasks(tx, familyId, memberId);
      return noFilesToRemove;
    },
    deleteData: ({ tx, familyId }) => {
      deleteTasksData(tx, familyId);
      return noFilesToRemove;
    },
  };
}
