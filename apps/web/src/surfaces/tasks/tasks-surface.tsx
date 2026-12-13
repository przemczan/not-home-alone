import { TASKS_MODULE_KEY, tasksEvents, type LiveEvent } from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { taskListsQueryKeys, taskQueryKey } from "../../api/tasks.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { NewTaskPage } from "./new-task-page.tsx";
import { TaskPage } from "./task-page.tsx";
import { TasksPage } from "./tasks-page.tsx";

/**
 * The queries an event of the module makes out of date, each event naming the task it touched:
 * the three views, as any change may move the task in, out of or within one, and that task. The
 * task's id is read through the event's own schema, so a malformed event refetches the views
 * alone rather than a made-up key.
 */
function taskQueries(definition: (typeof tasksEvents)[number]) {
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    return parsed.success
      ? [...taskListsQueryKeys, taskQueryKey(parsed.data.taskId)]
      : taskListsQueryKeys;
  };
}

/** Tasks: the views at `/tasks`, a new task at `/tasks/new`, each task at `/tasks/<id>`. */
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
    // A fixed path wins over the task's, so "new" is never read as a task's id.
    const newTaskRoute = createRoute({
      getParentRoute: () => parent,
      path: "new",
      component: NewTaskPage,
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
    return [tasksRoute, newTaskRoute, taskRoute];
  },
  liveQueries: Object.fromEntries(
    tasksEvents.map((definition) => [definition.type, taskQueries(definition)]),
  ),
};
