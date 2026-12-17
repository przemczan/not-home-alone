import {
  commentAddedEvent,
  commentDeletedEvent,
  TASKS_MODULE_KEY,
  tasksEvents,
  type LiveEvent,
} from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute, redirect, type AnyRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { taskCommentsQueryKey, taskListsQueryKeys, taskQueryKey } from "../../api/tasks.ts";
import { pointsPath, rewardsPath } from "../../shell/rewards-paths.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { NewTaskPage } from "./new-task-page.tsx";
import { ReminderSettingSection } from "./reminder-setting-section.tsx";
import { TaskPage } from "./task-page.tsx";
import { TasksPage } from "./tasks-page.tsx";
import { TasksTodayCard } from "./today-card.tsx";

/** The events of comments, which change no view nor the task itself. */
const otherEvents = [commentAddedEvent, commentDeletedEvent] as const;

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

/**
 * The points and rewards moved to their own module (docs/rewards/spec.md): their old address leads
 * to the new one, keeping its search.
 */
function movedRoute(parent: AnyRoute, path: string, to: string): AnyRoute {
  return createRoute({
    getParentRoute: () => parent,
    path,
    beforeLoad: ({ search }) => {
      throw redirect({ to, search, replace: true });
    },
  });
}

/**
 * Tasks: the views at `/tasks`, a new task at `/tasks/new`, each task at `/tasks/<id>`; the old
 * `/tasks/points` and `/tasks/rewards` lead to Rewards.
 */
export const tasksSurface: WebSurface = {
  key: TASKS_MODULE_KEY,
  navLabelKey: `${TASKS_MODULE_KEY}:name`,
  summaryKey: `${TASKS_MODULE_KEY}:summary`,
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
    const pointsRoute = movedRoute(parent, "points", pointsPath);
    const rewardsRoute = movedRoute(parent, "rewards", rewardsPath);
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
  todayCard: TasksTodayCard,
  notificationSettings: ReminderSettingSection,
  liveQueries: {
    ...Object.fromEntries(
      taskEvents.map((definition) => [definition.type, taskQueries(definition)]),
    ),
    [commentAddedEvent.type]: commentQueries(commentAddedEvent),
    [commentDeletedEvent.type]: commentQueries(commentDeletedEvent),
  },
};
