import {
  commentAddedEvent,
  commentDeletedEvent,
  pointsChangedEvent,
  purchaseChangedEvent,
  rewardChangedEvent,
  TASKS_MODULE_KEY,
  tasksEvents,
  type LiveEvent,
} from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  pointsHistoryQueryKey,
  pointsQueryKey,
  pointsTotalsQueryKey,
  purchasesQueryKey,
  rewardsQueryKey,
  taskCommentsQueryKey,
  taskListsQueryKeys,
  taskQueryKey,
} from "../../api/tasks.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { NewTaskPage } from "./new-task-page.tsx";
import { PointsPage } from "./points-page.tsx";
import { ReminderSettingSection } from "./reminder-setting-section.tsx";
import { RewardsPage } from "./rewards-page.tsx";
import { TaskPage } from "./task-page.tsx";
import { TasksPage } from "./tasks-page.tsx";

/**
 * The events of points and rewards, which name a member, a reward or a purchase instead, and of
 * comments, which change no view nor the task itself.
 */
const otherEvents = [
  pointsChangedEvent,
  rewardChangedEvent,
  purchaseChangedEvent,
  commentAddedEvent,
  commentDeletedEvent,
] as const;

/** The module's events that name a task. */
type TaskEventDefinition = Exclude<(typeof tasksEvents)[number], (typeof otherEvents)[number]>;

const taskEvents = tasksEvents.filter((definition): definition is TaskEventDefinition =>
  otherEvents.every((other) => other.type !== definition.type),
);

/**
 * The queries an event of the module makes out of date, each event naming the task it touched:
 * the three views, as any change may move the task in, out of or within one, and that task. The
 * task's id is read through the event's own schema, so a malformed event refetches the views
 * alone rather than a made-up key.
 */
function taskQueries(definition: TaskEventDefinition) {
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    return parsed.success
      ? [...taskListsQueryKeys, taskQueryKey(parsed.data.taskId)]
      : taskListsQueryKeys;
  };
}

/**
 * A member's points changed: the totals, and that member's history. A malformed event refetches
 * every points query rather than a made-up key.
 */
function pointsQueries(event: LiveEvent): readonly QueryKey[] {
  const parsed = pointsChangedEvent.schema.safeParse(event);
  return parsed.success
    ? [pointsTotalsQueryKey, pointsHistoryQueryKey(parsed.data.memberId)]
    : [pointsQueryKey];
}

/**
 * A comment was added to a task or deleted from it: that task's comments. A malformed event
 * refetches nothing, as no view shows comments.
 */
function commentQueries(
  definition: typeof commentAddedEvent | typeof commentDeletedEvent,
): (event: LiveEvent) => readonly QueryKey[] {
  return (event) => {
    const parsed = definition.schema.safeParse(event);
    return parsed.success ? [taskCommentsQueryKey(parsed.data.taskId)] : [];
  };
}

/** A reward was made, changed or deleted: the rewards. */
function rewardQueries(): readonly QueryKey[] {
  return [rewardsQueryKey];
}

/**
 * A purchase was made, given or turned down: every list of purchases. The points' own event
 * refetches the totals and history its points changed.
 */
function purchaseQueries(): readonly QueryKey[] {
  return [purchasesQueryKey];
}

/**
 * Tasks: the views at `/tasks`, a new task at `/tasks/new`, the points at `/tasks/points`, the
 * rewards at `/tasks/rewards`, each task at `/tasks/<id>`.
 */
export const tasksSurface: WebSurface = {
  key: TASKS_MODULE_KEY,
  navLabelKey: `${TASKS_MODULE_KEY}:name`,
  navIcon: "list-checks",
  routes: (parent) => {
    const tasksRoute = createRoute({
      getParentRoute: () => parent,
      path: "/",
      component: TasksPage,
    });
    // A fixed path wins over the task's, so "new", "points" or "rewards" is never read as a task's
    // id.
    const newTaskRoute = createRoute({
      getParentRoute: () => parent,
      path: "new",
      component: NewTaskPage,
    });
    const pointsRoute = createRoute({
      getParentRoute: () => parent,
      path: "points",
      component: PointsPage,
    });
    const rewardsRoute = createRoute({
      getParentRoute: () => parent,
      path: "rewards",
      component: RewardsPage,
    });
    const taskRoute = createRoute({
      getParentRoute: () => parent,
      path: "$taskId",
      component: TaskRoute,
    });
    // Its return type is given, so the route's type doesn't depend on the component reading it.
    function TaskRoute(): ReactNode {
      const { taskId } = taskRoute.useParams();
      // Keyed by the task, so an open form or a confirmation never carries over to another task.
      return <TaskPage key={taskId} taskId={taskId} />;
    }
    return [tasksRoute, newTaskRoute, pointsRoute, rewardsRoute, taskRoute];
  },
  notificationSettings: ReminderSettingSection,
  liveQueries: {
    ...Object.fromEntries(
      taskEvents.map((definition) => [definition.type, taskQueries(definition)]),
    ),
    [pointsChangedEvent.type]: pointsQueries,
    [rewardChangedEvent.type]: rewardQueries,
    [purchaseChangedEvent.type]: purchaseQueries,
    [commentAddedEvent.type]: commentQueries(commentAddedEvent),
    [commentDeletedEvent.type]: commentQueries(commentDeletedEvent),
  },
};
