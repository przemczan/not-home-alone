import { REWARDS_MODULE_KEY, taskViews, type Task, type TaskView } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Icon,
  PageHeader,
  PageLayout,
  SegmentedControl,
  TabPanel,
  Tabs,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCompletedTasks, useTasks } from "../../api/tasks.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { useModuleOn } from "../../shell/use-module-on.ts";
import { pointsPath, rewardsPath } from "../../shell/rewards-paths.ts";
import { newTaskPath, taskPath } from "./paths.ts";
import { mayEdit, mayFilterWaiting } from "./task-rules.ts";
import {
  Assignee,
  checklistProgress,
  dueText,
  PointsMark,
  PriorityBadge,
  PrivateMark,
  RepeatMark,
  WaitingBadge,
} from "./task-parts.tsx";
import { useTaskViewer } from "./use-task-viewer.ts";

const emptyKeys = {
  mine: "list.emptyMine",
  all: "list.emptyAll",
  completed: "list.emptyCompleted",
  waiting: "list.emptyWaiting",
} as const;

/** The All view's filter, a Parent's alone: every task, or those waiting for their approval. */
const allFilters = ["every", "waiting"] as const;
type AllFilter = (typeof allFilters)[number];

/** The tasks in three views, My tasks first, each card leading to its task's screen. */
export function TasksPage() {
  const { t } = useTranslation("tasks");
  const tabsId = useId();
  const viewer = useTaskViewer();
  const rewardsOn = useModuleOn(REWARDS_MODULE_KEY);
  const [view, setView] = useState<TaskView>("mine");

  return (
    <PageLayout>
      <PageHeader
        title={t("list.title")}
        actions={
          <>
            {rewardsOn ? (
              <>
                <RouterButtonLink
                  to={pointsPath}
                  variant="secondary"
                  iconLeft={<Icon name="activity" size={14} />}
                >
                  {t("list.points")}
                </RouterButtonLink>
                <RouterButtonLink
                  to={rewardsPath}
                  variant="secondary"
                  iconLeft={<Icon name="shopping-cart" size={14} />}
                >
                  {t("list.rewards")}
                </RouterButtonLink>
              </>
            ) : null}
            {viewer !== undefined && mayEdit(viewer) ? (
              <RouterButtonLink to={newTaskPath} iconLeft={<Icon name="plus" size={14} />}>
                {t("list.addTask")}
              </RouterButtonLink>
            ) : null}
          </>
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
      <TabPanel tabsId={tabsId} value={view}>
        {view === "completed" ? (
          <CompletedTasks />
        ) : (
          <OpenTasks
            view={view}
            filterable={view === "all" && viewer !== undefined && mayFilterWaiting(viewer)}
          />
        )}
      </TabPanel>
    </PageLayout>
  );
}

/**
 * My tasks or All: every open and waiting task of the view at once. A Parent's All view filters
 * the tasks waiting for approval on the page itself, as the server lists them with the rest.
 */
function OpenTasks({
  view,
  filterable,
}: {
  readonly view: Exclude<TaskView, "completed">;
  readonly filterable: boolean;
}) {
  const { t } = useTranslation("tasks");
  const tasks = useTasks(view);
  const [filter, setFilter] = useState<AllFilter>("every");
  if (tasks.isError) return <Alert tone="danger">{t("list.loadFailed")}</Alert>;
  if (!tasks.isSuccess) return null;
  if (!filterable) return <TaskCards view={view} tasks={tasks.data.tasks} />;
  const waitingOnly = filter === "waiting";
  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        aria-label={t("list.filterLabel")}
        className="self-start"
        options={[
          { value: "every", label: t("list.filterEvery") },
          { value: "waiting", label: t("list.filterWaiting") },
        ]}
        value={filter}
        onChange={(value) => {
          const chosen = allFilters.find((candidate) => candidate === value);
          if (chosen !== undefined) setFilter(chosen);
        }}
      />
      <TaskCards
        view={view}
        empty={waitingOnly ? "waiting" : view}
        tasks={
          waitingOnly
            ? tasks.data.tasks.filter((task) => task.status === "waiting-for-approval")
            : tasks.data.tasks
        }
      />
    </div>
  );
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

function TaskCards({
  view,
  tasks,
  empty = view,
}: {
  readonly view: TaskView;
  readonly tasks: readonly Task[];
  /** What the empty view says, the view's own words unless a filter empties it. */
  readonly empty?: keyof typeof emptyKeys;
}) {
  const { t } = useTranslation("tasks");
  const rewardsOn = useModuleOn(REWARDS_MODULE_KEY);
  if (tasks.length === 0) {
    return (
      <Card padding="none">
        <EmptyState icon="list-checks" title={t(emptyKeys[empty])} compact />
      </Card>
    );
  }
  return (
    <Card padding="none">
      <ul aria-label={t(`views.${view}`)} className="m-0 flex list-none flex-col p-0">
        {tasks.map((task) => (
          <li key={task.id} className="border-t border-solid border-border first:border-t-0">
            <TaskCard task={task} showPoints={rewardsOn} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * The whole row is the link: its name starts with the task's title. Its points show only while
 * the member may use Rewards.
 */
function TaskCard({ task, showPoints }: { readonly task: Task; readonly showPoints: boolean }) {
  const { t, i18n } = useTranslation("tasks");
  const due = dueText(task, t, i18n.language);
  const progress = checklistProgress(task, t);
  const done = task.status === "done";

  return (
    <Link
      to={taskPath(task.id)}
      className="flex min-h-row items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-accent focus-ring-inset"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span
          className={
            done
              ? "type-body font-semibold wrap-anywhere text-subtle-foreground line-through"
              : "type-body font-semibold wrap-anywhere"
          }
        >
          {task.title}
        </span>{" "}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 type-body-sm text-subtle-foreground">
          {task.status === "waiting-for-approval" ? (
            <>
              <WaitingBadge />{" "}
            </>
          ) : null}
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
          {showPoints && task.points > 0 ? (
            <>
              <PointsMark points={task.points} />{" "}
            </>
          ) : null}
          {task.private ? <PrivateMark /> : null}
        </span>{" "}
        <Assignee assigneeId={task.assigneeId} />
      </span>
      <Icon name="chevron-right" size={16} className="flex-none text-subtle-foreground" />
    </Link>
  );
}
