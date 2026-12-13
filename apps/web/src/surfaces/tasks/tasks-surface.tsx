import {
  pointsChangedEvent,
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
  taskListsQueryKeys,
  taskQueryKey,
} from "../../api/tasks.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { NewTaskPage } from "./new-task-page.tsx";
import { PointsPage } from "./points-page.tsx";
import { TaskPage } from "./task-page.tsx";
import { TasksPage } from "./tasks-page.tsx";

/** The module's events that name a task; the points' event names a member instead. */
type TaskEventDefinition = Exclude<(typeof tasksEvents)[number], typeof pointsChangedEvent>;

const taskEvents = tasksEvents.filter(
  (definition): definition is TaskEventDefinition => definition.type !== pointsChangedEvent.type,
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
 * Tasks: the views at `/tasks`, a new task at `/tasks/new`, the points at `/tasks/points`, each
 * task at `/tasks/<id>`.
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
    // A fixed path wins over the task's, so "new" or "points" is never read as a task's id.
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
    return [tasksRoute, newTaskRoute, pointsRoute, taskRoute];
  },
  liveQueries: {
    ...Object.fromEntries(
      taskEvents.map((definition) => [definition.type, taskQueries(definition)]),
    ),
    [pointsChangedEvent.type]: pointsQueries,
  },
};
