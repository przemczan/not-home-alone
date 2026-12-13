import { taskViews, type Task, type TaskView } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Icon,
  PageHeader,
  TabPanel,
  Tabs,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCompletedTasks, useTasks } from "../../api/tasks.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { newTaskPath, taskPath } from "./paths.ts";
import { mayEdit } from "./task-rules.ts";
import {
  Assignee,
  checklistProgress,
  dueText,
  PriorityBadge,
  PrivateMark,
  RepeatMark,
} from "./task-parts.tsx";
import { useTaskViewer } from "./use-task-viewer.ts";

const emptyKeys = {
  mine: "list.emptyMine",
  all: "list.emptyAll",
  completed: "list.emptyCompleted",
} as const;

/** The tasks in three views, My tasks first, each card leading to its task's screen. */
export function TasksPage() {
  const { t } = useTranslation("tasks");
  const tabsId = useId();
  const viewer = useTaskViewer();
  const [view, setView] = useState<TaskView>("mine");

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title={t("list.title")}
        actions={
          viewer !== undefined && mayEdit(viewer) ? (
            <RouterButtonLink to={newTaskPath} iconLeft={<Icon name="plus" size={14} />}>
              {t("list.addTask")}
            </RouterButtonLink>
          ) : null
        }
      >
        <Tabs
          id={tabsId}
          aria-label={t("views.label")}
          value={view}
          tabs={taskViews.map((value) => ({ value, label: t(`views.${value}`) }))}
          onChange={(value) => {
            const chosen = taskViews.find((candidate) => candidate === value);
            if (chosen !== undefined) setView(chosen);
          }}
        />
      </PageHeader>
      <TabPanel tabsId={tabsId} value={view} className="focus-visible:shadow-focus">
        {view === "completed" ? <CompletedTasks /> : <OpenTasks view={view} />}
      </TabPanel>
    </div>
  );
}

/** My tasks or All: every open task of the view at once. */
function OpenTasks({ view }: { readonly view: Exclude<TaskView, "completed"> }) {
  const { t } = useTranslation("tasks");
  const tasks = useTasks(view);
  if (tasks.isError) return <Alert tone="danger">{t("list.loadFailed")}</Alert>;
  if (!tasks.isSuccess) return null;
  return <TaskCards view={view} tasks={tasks.data.tasks} />;
}

/** Completed: the newest done first, older ones a page at a time. */
function CompletedTasks() {
  const { t } = useTranslation("tasks");
  const tasks = useCompletedTasks();
  if (tasks.isError && !tasks.isSuccess) return <Alert tone="danger">{t("list.loadFailed")}</Alert>;
  if (!tasks.isSuccess) return null;
  return (
    <div className="flex flex-col gap-4">
      <TaskCards view="completed" tasks={tasks.data.pages.flatMap((page) => page.tasks)} />
      {tasks.isFetchNextPageError ? <Alert tone="danger">{t("list.loadFailed")}</Alert> : null}
      {tasks.hasNextPage ? (
        <div>
          <Button
            variant="secondary"
            loading={tasks.isFetchingNextPage}
            onClick={() => {
              void tasks.fetchNextPage();
            }}
          >
            {t("list.loadMore")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function TaskCards({ view, tasks }: { readonly view: TaskView; readonly tasks: readonly Task[] }) {
  const { t } = useTranslation("tasks");
  if (tasks.length === 0) {
    return (
      <Card padding="none">
        <EmptyState icon="list-checks" title={t(emptyKeys[view])} compact />
      </Card>
    );
  }
  return (
    <Card padding="none">
      <ul aria-label={t(`views.${view}`)} className="m-0 flex list-none flex-col p-0">
        {tasks.map((task) => (
          <li key={task.id} className="border-t border-solid border-border first:border-t-0">
            <TaskCard task={task} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The whole row is the link: its name starts with the task's title. */
function TaskCard({ task }: { readonly task: Task }) {
  const { t, i18n } = useTranslation("tasks");
  const due = dueText(task, t, i18n.language);
  const progress = checklistProgress(task, t);
  const done = task.status === "done";

  return (
    <Link
      to={taskPath(task.id)}
      className="flex min-h-row items-center gap-3 px-4 py-3 text-fg-1 no-underline hover:bg-control-hover focus-visible:shadow-focus"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span
          className={
            done
              ? "type-body font-semibold wrap-anywhere text-fg-3 line-through"
              : "type-body font-semibold wrap-anywhere"
          }
        >
          {task.title}
        </span>{" "}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 type-body-sm text-fg-3">
          <span>{t(`categories.${task.category}`)}</span> <PriorityBadge priority={task.priority} />{" "}
          {due === undefined ? null : (
            <span className="inline-flex items-center gap-1">
              <Icon name="calendar" size={14} />
              {due}
            </span>
          )}{" "}
          {task.repeat === null ? null : <RepeatMark repeat={task.repeat} />}{" "}
          {progress === undefined ? null : (
            <span className="inline-flex items-center gap-1">
              <Icon name="list-checks" size={14} />
              {progress}
            </span>
          )}{" "}
          {task.private ? <PrivateMark /> : null}
        </span>{" "}
        <Assignee assigneeId={task.assigneeId} />
      </span>
      <Icon name="chevron-right" size={16} className="flex-none text-fg-3" />
    </Link>
  );
}
