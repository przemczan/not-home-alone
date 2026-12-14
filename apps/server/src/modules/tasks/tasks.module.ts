import { TASKS_MODULE_KEY, tasksEvents } from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModuleNotificationType,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { tasksRouteHandlers } from "./adapters/http/tasks-handlers.ts";
import { LiveTaskChanges } from "./adapters/live-updates/live-task-changes.ts";
import {
  PlatformReminderSchedule,
  TASK_REMINDER,
} from "./adapters/notifications/platform-reminder-schedule.ts";
import {
  MENTIONED,
  PlatformTaskNotifications,
  PURCHASE_GIVEN,
  PURCHASE_TURNED_DOWN,
  REWARD_PURCHASE_WAITING,
  TASK_APPROVED,
  TASK_GIVEN,
  TASK_SENT_BACK,
  TASK_WAITING_FOR_APPROVAL,
} from "./adapters/notifications/task-notifications.ts";
import { SqliteCommentRepository } from "./adapters/sqlite/sqlite-comment-repository.ts";
import { SqlitePointsRepository } from "./adapters/sqlite/sqlite-points-repository.ts";
import {
  deleteMemberReminderSetting,
  deleteReminderSettings,
  SqliteReminderSettingRepository,
} from "./adapters/sqlite/sqlite-reminder-setting-repository.ts";
import { SqliteRewardRepository } from "./adapters/sqlite/sqlite-reward-repository.ts";
import {
  deleteMemberPrivateTasks,
  deleteTasksData,
  SqliteTaskRepository,
} from "./adapters/sqlite/sqlite-task-repository.ts";
import { SqliteSeriesRepository } from "./adapters/sqlite/sqlite-series-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { AddComment } from "./application/add-comment.ts";
import { AdjustPoints } from "./application/adjust-points.ts";
import { ApproveTask } from "./application/approve-task.ts";
import { ListAssignees } from "./application/assignees.ts";
import { BuyReward } from "./application/buy-reward.ts";
import { ChangeReward } from "./application/change-reward.ts";
import { ChangeTask } from "./application/change-task.ts";
import { CreateReward } from "./application/create-reward.ts";
import { CreateTask } from "./application/create-task.ts";
import { DeleteComment } from "./application/delete-comment.ts";
import { DeleteReward } from "./application/delete-reward.ts";
import { DeleteTask } from "./application/delete-task.ts";
import { GetPointsHistory } from "./application/get-points-history.ts";
import { GetTask } from "./application/get-task.ts";
import { GivePurchase } from "./application/give-purchase.ts";
import { ListComments } from "./application/list-comments.ts";
import { ListPointsTotals } from "./application/list-points-totals.ts";
import { ListPurchases } from "./application/list-purchases.ts";
import { ListRewards } from "./application/list-rewards.ts";
import { ListTasks } from "./application/list-tasks.ts";
import { MarkTaskDone } from "./application/mark-task-done.ts";
import { GetReminderSetting, SetReminderSetting } from "./application/reminder-setting.ts";
import { SendBackTask } from "./application/send-back-task.ts";
import { ShareTask } from "./application/share-task.ts";
import { TaskReminders } from "./application/task-reminders.ts";
import { TickChecklistStep } from "./application/tick-checklist-step.ts";
import { TurnDownPurchase } from "./application/turn-down-purchase.ts";
import { UndoTaskDone } from "./application/undo-task-done.ts";
import { UntickChecklistStep } from "./application/untick-checklist-step.ts";
import { todayIn } from "./domain/today.ts";
import type { FamilyCalendar } from "./ports/family-calendar.ts";
import type { Members } from "./ports/members.ts";

/**
 * The composition root of tasks: shared and private tasks, giving them, their checklists,
 * recurring tasks, approval and points, rewards, and comments (docs/tasks/spec.md).
 */
export function createTasksModule(platform: ModulePlatform): ModuleDefinition {
  const tasks = new SqliteTaskRepository(platform.database.db);
  const points = new SqlitePointsRepository(platform.database.db);
  const rewards = new SqliteRewardRepository(platform.database.db);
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
  const writing = {
    tasks,
    series: new SqliteSeriesRepository(platform.database.db),
    points,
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
   * A notification type of a purchase, its item the purchase's id, its texts as `notificationType`'s.
   * Each shows only to a member who sees the purchase: its buyer, or a Parent.
   */
  function purchaseNotificationType(name: string, keyName: string): ModuleNotificationType {
    return {
      ...notificationType(name, keyName),
      itemVisibleTo: (purchaseId, member) => {
        const buyerId = rewards.buyerOf(purchaseId, member.memberId);
        return buyerId !== undefined && (buyerId === member.memberId || member.role === "parent");
      },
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
        approveTask: new ApproveTask(writing),
        sendBackTask: new SendBackTask(writing),
        listPointsTotals: new ListPointsTotals(points, members),
        getPointsHistory: new GetPointsHistory(points),
        adjustPoints: new AdjustPoints(writing),
        listRewards: new ListRewards(rewards),
        createReward: new CreateReward(writing),
        changeReward: new ChangeReward(writing),
        deleteReward: new DeleteReward(writing),
        buyReward: new BuyReward(writing),
        listPurchases: new ListPurchases(rewards),
        givePurchase: new GivePurchase(writing),
        turnDownPurchase: new TurnDownPurchase(writing),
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
      purchaseNotificationType(REWARD_PURCHASE_WAITING, "rewardPurchaseWaiting"),
      purchaseNotificationType(PURCHASE_GIVEN, "purchaseGiven"),
      purchaseNotificationType(PURCHASE_TURNED_DOWN, "purchaseTurnedDown"),
      commentNotificationType(MENTIONED, "mentioned"),
      // Its body has a date and a time variant, which the reminder's `context` param picks.
      notificationType(TASK_REMINDER, "taskReminder"),
    ],
    // A removed member's private tasks go with their steps and series; their shared tasks stay, still given
    // to them and naming them, shown as removed (docs/modules/decisions/0012-removed-member-handler.md).
    // Those rows keep pointing at the member, so removal keeps the member's row, marked removed.
    // Their points entries stay too, so a Parent still reads their history (tasks 0011), and so
    // do their purchases; a waiting one leaves the Parents' list, and its notifications go with it.
    // Their comments on shared tasks stay, naming them; those on their private tasks go with the
    // tasks, by cascade, and nobody else was ever told of them, as only the owner sees the task.
    memberRemoved: ({ tx, familyId, memberId }) => {
      deleteMemberPrivateTasks(tx, familyId, memberId);
      deleteMemberReminderSetting(tx, familyId, memberId);
      const waiting = SqliteRewardRepository.waitingPurchaseIdsOf(tx, familyId, memberId);
      for (const purchaseId of waiting) writing.notifications.purchaseWaitingTakenBack(purchaseId);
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
