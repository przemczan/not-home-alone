import {
  REWARDS_MODULE_KEY,
  TASKS_MODULE_KEY,
  tasksEvents,
  tasksRoutes,
} from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModuleNotificationType,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { taskAssistantActions } from "./adapters/assistant/task-actions.ts";
import { connectionTasks } from "./adapters/http/connection-tasks.ts";
import { tasksRouteHandlers } from "./adapters/http/tasks-handlers.ts";
import { LiveTaskChanges } from "./adapters/live-updates/live-task-changes.ts";
import {
  PlatformReminderSchedule,
  TASK_REMINDER,
} from "./adapters/notifications/platform-reminder-schedule.ts";
import {
  MENTIONED,
  PlatformTaskNotifications,
  TASK_APPROVED,
  TASK_GIVEN,
  TASK_SENT_BACK,
  TASK_WAITING_FOR_APPROVAL,
} from "./adapters/notifications/task-notifications.ts";
import { SqliteCommentRepository } from "./adapters/sqlite/sqlite-comment-repository.ts";
import {
  deleteMemberReminderSetting,
  deleteReminderSettings,
  SqliteReminderSettingRepository,
} from "./adapters/sqlite/sqlite-reminder-setting-repository.ts";
import {
  deleteMemberPrivateTasks,
  deleteTasksData,
  SqliteTaskRepository,
} from "./adapters/sqlite/sqlite-task-repository.ts";
import { SqliteSeriesRepository } from "./adapters/sqlite/sqlite-series-repository.ts";
import { SqliteTaskPoints } from "./adapters/sqlite/sqlite-task-points.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { AddConnectionTask } from "./application/add-connection-task.ts";
import { AddComment } from "./application/add-comment.ts";
import { ApproveTask } from "./application/approve-task.ts";
import { ListAssignees } from "./application/assignees.ts";
import { ChangeTask } from "./application/change-task.ts";
import { CreateTask } from "./application/create-task.ts";
import { DeleteComment } from "./application/delete-comment.ts";
import { DeleteTask } from "./application/delete-task.ts";
import { GetTask } from "./application/get-task.ts";
import { ListComments } from "./application/list-comments.ts";
import { ListTasks } from "./application/list-tasks.ts";
import { MarkTaskDone } from "./application/mark-task-done.ts";
import { PointsAdded } from "./application/points-added.ts";
import { GetReminderSetting, SetReminderSetting } from "./application/reminder-setting.ts";
import { SendBackTask } from "./application/send-back-task.ts";
import { ShareTask } from "./application/share-task.ts";
import { TaskReminders } from "./application/task-reminders.ts";
import { TasksLinkTarget } from "./application/tasks-link-target.ts";
import { TasksSearch } from "./application/tasks-search.ts";
import { TickChecklistStep } from "./application/tick-checklist-step.ts";
import { UndoTaskDone } from "./application/undo-task-done.ts";
import { UntickChecklistStep } from "./application/untick-checklist-step.ts";
import { todayIn } from "./domain/today.ts";
import type { FamilyCalendar } from "./ports/family-calendar.ts";
import type { Members } from "./ports/members.ts";
import type { RewardsSwitch } from "./ports/rewards-switch.ts";

/**
 * The composition root of tasks: shared and private tasks, giving them, their checklists,
 * recurring tasks, approval and the points it adds, and comments (docs/tasks/spec.md). Rewards,
 * the points history and purchases are the rewards module's, in ./rewards, which needs tasks;
 * tasks never imports it, and reads only whether it is on.
 */
export function createTasksModule(platform: ModulePlatform): ModuleDefinition {
  const madeThrough = platform.madeThrough.of(TASKS_MODULE_KEY);
  const tasks = new SqliteTaskRepository(platform.database.db, madeThrough);
  const comments = new SqliteCommentRepository(platform.database.db);
  const members: Members = {
    find: (memberId) => platform.members.find(memberId),
    list: () => platform.members.list(),
    parents: () => platform.members.parents(),
    permissionOf: (member) => platform.members.permissionFor(member, TASKS_MODULE_KEY),
  };
  // Read on the connection the repositories share, so inside a change's transaction.
  const calendar: FamilyCalendar = {
    today: () => todayIn(platform.timeZones.family(platform.database.db), platform.clock.now()),
  };
  const reminderSettings = new SqliteReminderSettingRepository(platform.database.db);
  const transactions = new SqliteTransactionRunner(platform.database.sqlite);
  // Read and written on the connection the repositories share, so inside a change's transaction.
  const reminders = new TaskReminders({
    tasks,
    settings: reminderSettings,
    schedule: new PlatformReminderSchedule(platform),
    timeZones: {
      family: () => platform.timeZones.family(platform.database.db),
      ofMember: (memberId) => platform.timeZones.ofMember(platform.database.db, memberId),
    },
    members,
    clock: platform.clock,
  });
  // Read at each change, so a switch takes effect at once (docs/rewards/spec.md, While Rewards is off).
  const rewards: RewardsSwitch = { isOn: () => platform.modules.isOn(REWARDS_MODULE_KEY) };
  const writing = {
    tasks,
    series: new SqliteSeriesRepository(platform.database.db),
    points: new SqliteTaskPoints(platform.database.db),
    rewards,
    comments,
    transactions,
    changes: new LiveTaskChanges(platform.liveEvents, members),
    notifications: new PlatformTaskNotifications(platform.notifications, platform.members),
    members,
    clock: platform.clock,
    calendar,
    reminders,
  };

  const listTasks = new ListTasks(tasks);
  const createTask = new CreateTask(writing);
  const getTask = new GetTask(tasks);
  const changeTask = new ChangeTask(writing);
  const markTaskDone = new MarkTaskDone(writing);

  /**
   * A notification type of tasks, its texts under `notifications.<keyName>` of the module's
   * translations. Each shows only while the member still sees its task: a private task is its
   * owner's alone, even once it was given to them.
   */
  function notificationType(name: string, keyName: string): ModuleNotificationType {
    return {
      name,
      titleKey: `notifications.${keyName}.title`,
      bodyKey: `notifications.${keyName}.body`,
      settingsLabelKey: `notifications.${keyName}.settingsLabel`,
      audience: "members",
      itemVisibleTo: (taskId, member) => tasks.visibleTo(taskId, member.memberId),
    };
  }

  /**
   * The notification type of a mention, its item the comment's id, its texts as
   * `notificationType`'s. It shows only while the comment is there and the member sees its task.
   */
  function commentNotificationType(name: string, keyName: string): ModuleNotificationType {
    return {
      ...notificationType(name, keyName),
      itemVisibleTo: (commentId, member) => {
        const taskId = comments.taskOf(commentId, member.memberId);
        return taskId !== undefined && tasks.visibleTo(taskId, member.memberId);
      },
    };
  }

  return {
    key: TASKS_MODULE_KEY,
    nameKey: "name",
    // docs/accounts-and-access/decisions/0017-role-defaults-per-module.md: a Parent edits tasks, a
    // Child does their own with view.
    roleDefaults: { parent: "edit", child: "view" },
    routes: tasksRouteHandlers(
      {
        listTasks,
        createTask,
        listAssignees: new ListAssignees(members),
        getTask,
        changeTask,
        deleteTask: new DeleteTask(writing),
        shareTask: new ShareTask(writing),
        markTaskDone,
        undoTaskDone: new UndoTaskDone(writing),
        tickChecklistStep: new TickChecklistStep(writing),
        untickChecklistStep: new UntickChecklistStep(writing),
        approveTask: new ApproveTask(writing),
        sendBackTask: new SendBackTask(writing),
        pointsAdded: new PointsAdded(writing.points),
        madeThrough,
        listComments: new ListComments(tasks, comments),
        addComment: new AddComment(writing),
        deleteComment: new DeleteComment(writing),
        getReminderSetting: new GetReminderSetting(reminderSettings),
        setReminderSetting: new SetReminderSetting({
          settings: reminderSettings,
          reminders,
          transactions,
          clock: platform.clock,
        }),
      },
      members,
    ),
    eventTypes: tasksEvents,
    notificationTypes: [
      notificationType(TASK_GIVEN, "taskGiven"),
      notificationType(TASK_WAITING_FOR_APPROVAL, "taskWaitingForApproval"),
      notificationType(TASK_APPROVED, "taskApproved"),
      notificationType(TASK_SENT_BACK, "taskSentBack"),
      commentNotificationType(MENTIONED, "mentioned"),
      // Its body has a date and a time variant, which the reminder's `context` param picks.
      notificationType(TASK_REMINDER, "taskReminder"),
    ],
    // The member's own and "Anyone" tasks due today or overdue (docs/tasks/spec.md#today-card).
    todayCards: [{ key: "due", reads: [tasksRoutes.listTasks] }],
    linkTarget: new TasksLinkTarget(tasks, members),
    search: new TasksSearch(tasks, madeThrough),
    assistant: taskAssistantActions({
      listTasks,
      createTask,
      getTask,
      changeTask,
      markTaskDone,
      madeThrough,
      members,
    }),
    connectionTasks: connectionTasks(new AddConnectionTask(writing)),
    // A removed member's private tasks go with their steps and series; their shared tasks stay, still given
    // to them and naming them, shown as removed (docs/modules/decisions/0012-removed-member-handler.md).
    // Those rows keep pointing at the member, so removal keeps the member's row, marked removed.
    // Their points and purchases are rewards' (docs/rewards/spec.md).
    // Their comments on shared tasks stay, naming them; those on their private tasks go with the
    // tasks, by cascade, and nobody else was ever told of them, as only the owner sees the task.
    memberRemoved: ({ tx, familyId, memberId }) => {
      madeThrough.removed(deleteMemberPrivateTasks(tx, familyId, memberId));
      deleteMemberReminderSetting(tx, familyId, memberId);
      return noFilesToRemove;
    },
    deleteData: ({ tx, familyId }) => {
      deleteTasksData(tx, familyId);
      deleteReminderSettings(tx, familyId);
      return noFilesToRemove;
    },
    // Tasks declares no `nextReminders`: each recurring copy is a task of its own, whose reminder
    // is written when it is made (docs/tasks/decisions/0012-reminders-as-built.md).
    memberTimeZonesChanged: ({ familyId, memberIds }) => {
      reminders.syncMembers(familyId, memberIds);
    },
  };
}
