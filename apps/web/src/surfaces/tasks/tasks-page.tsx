import { REWARDS_MODULE_KEY, taskViews, type Task, type TaskView } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PageHeader,
  PageLayout,
  Section,
  SegmentedControl,
  TabPanel,
  Tabs,
  type IconName,
} from "@nothomealone/design-system";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCompletedTasks, useTasks } from "../../api/tasks.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { useModuleOn } from "../../shell/use-module-on.ts";
import { newTaskPath } from "./paths.ts";
import { groupByDue, type DueGroup } from "./task-groups.ts";
import { TaskRow, useFamilyToday } from "./task-parts.tsx";
import { mayEdit, mayFilterWaiting } from "./task-rules.ts";
import { useTaskViewer } from "./use-task-viewer.ts";

/** What each view says while it has no task: its icon, title and sentence. */
const empties = {
  mine: { icon: "list-checks", title: "list.emptyMineTitle", text: "list.emptyMine" },
  all: { icon: "list-checks", title: "list.emptyAllTitle", text: "list.emptyAll" },
  completed: {
    icon: "circle-check",
    title: "list.emptyCompletedTitle",
    text: "list.emptyCompleted",
  },
  waiting: { icon: "hourglass", title: "list.emptyWaitingTitle", text: "list.emptyWaiting" },
} as const satisfies Record<
  string,
  { readonly icon: IconName; readonly title: string; readonly text: string }
>;
type Empty = keyof typeof empties;

/** The All view's filter, a Parent's alone: every task, or those waiting for their approval. */
const allFilters = ["every", "waiting"] as const;
type AllFilter = (typeof allFilters)[number];

/**
 * The tasks in three views, My tasks first, each row leading to its task's screen. The open tasks
 * show grouped by when they are due; the points and rewards live in Rewards, never here.
 */
export function TasksPage() {
  const { t } = useTranslation("tasks");
  const tabsId = useId();
  const viewer = useTaskViewer();
  const [view, setView] = useState<TaskView>("mine");
  const canEdit = viewer !== undefined && mayEdit(viewer);

  return (
    <PageLayout>
      <PageHeader title={t("list.title")} actions={canEdit ? <NewTaskLink /> : null}>
        <Tabs
          id={tabsId}
          aria-label={t("views.label")}
          moreLabel={t("tabs.more", { ns: "common" })}
          value={view}
          tabs={taskViews.map((value) => ({ value, label: t(`views.${value}`) }))}
          onChange={(value) => {
            const chosen = taskViews.find((candidate) => candidate === value);
            if (chosen !== undefined) setView(chosen);
          }}
        />
      </PageHeader>
      <TabPanel tabsId={tabsId} value={view} className="flex min-w-0 flex-col gap-4">
        {view === "completed" ? (
          <CompletedTasks />
        ) : (
          <OpenTasks
            view={view}
            canEdit={canEdit}
            filterable={view === "all" && viewer !== undefined && mayFilterWaiting(viewer)}
          />
        )}
      </TabPanel>
    </PageLayout>
  );
}

/** Opens a new task in its form. */
function NewTaskLink() {
  const { t } = useTranslation("tasks");
  return (
    <RouterButtonLink to={newTaskPath} iconLeft={<Icon name="plus" size={14} />}>
      {t("list.newTask")}
    </RouterButtonLink>
  );
}

/**
 * My tasks or All: every open and waiting task of the view at once, grouped by when it is due. A
 * Parent's All view filters the tasks waiting for approval on the page itself, as the server lists
 * them with the rest.
 */
function OpenTasks({
  view,
  canEdit,
  filterable,
}: {
  readonly view: Exclude<TaskView, "completed">;
  readonly canEdit: boolean;
  readonly filterable: boolean;
}) {
  const { t } = useTranslation("tasks");
  const tasks = useTasks(view);
  const [filter, setFilter] = useState<AllFilter>("every");
  if (tasks.isPending) return <TasksLoading />;
  if (tasks.isLoadingError) {
    return (
      <TasksFailed
        retrying={tasks.isFetching}
        onRetry={() => {
          void tasks.refetch();
        }}
      />
    );
  }
  const all = tasks.data.tasks;
  const waiting = all.filter((task) => task.status === "waiting-for-approval");
  const waitingOnly = filterable && filter === "waiting";
  const shown = waitingOnly ? waiting : all;
  return (
    <>
      {filterable ? (
        <SegmentedControl
          aria-label={t("list.filterLabel")}
          className="self-start"
          options={[
            { value: "every", label: t("list.filterEvery") },
            {
              value: "waiting",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  {t("list.filterWaiting")}
                  {waiting.length > 0 ? (
                    <span className="type-caption text-subtle-foreground tabular-nums">
                      {waiting.length}
                    </span>
                  ) : null}
                </span>
              ),
            },
          ]}
          value={filter}
          onChange={(value) => {
            const chosen = allFilters.find((candidate) => candidate === value);
            if (chosen !== undefined) setFilter(chosen);
          }}
        />
      ) : null}
      {shown.length === 0 ? (
        <TasksEmpty
          empty={waitingOnly ? "waiting" : view}
          action={view === "mine" && canEdit ? <NewTaskLink /> : undefined}
        />
      ) : (
        <DueGroups tasks={shown} />
      )}
    </>
  );
}

const groupTitles = {
  overdue: "list.groups.overdue",
  today: "list.groups.today",
  upcoming: "list.groups.upcoming",
  noDate: "list.groups.noDate",
} as const satisfies Record<DueGroup, string>;

/** The open tasks under Overdue, Today, Coming up and No due date; an empty group isn't shown. */
function DueGroups({ tasks }: { readonly tasks: readonly Task[] }) {
  const { t } = useTranslation("tasks");
  const today = useFamilyToday();
  return groupByDue(tasks, today).map(({ group, tasks: grouped }) => (
    <TaskSection
      key={group}
      title={t(groupTitles[group])}
      tone={group === "overdue" ? "danger" : "plain"}
      tasks={grouped}
      today={today}
    />
  ));
}

/** Completed: the newest done first, older ones a page at a time. */
function CompletedTasks() {
  const { t } = useTranslation("tasks");
  const tasks = useCompletedTasks();
  const today = useFamilyToday();
  if (tasks.isPending) return <TasksLoading />;
  if (tasks.isLoadingError) {
    return (
      <TasksFailed
        retrying={tasks.isFetching}
        onRetry={() => {
          void tasks.refetch();
        }}
      />
    );
  }
  const done = tasks.data.pages.flatMap((page) => page.tasks);
  if (done.length === 0) return <TasksEmpty empty="completed" />;
  return (
    <>
      <TaskSection title={t("list.groups.done")} tone="plain" tasks={done} today={today} />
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
    </>
  );
}

/** A titled group of tasks with how many it holds, each a row in one card. */
function TaskSection({
  title,
  tone,
  tasks,
  today,
}: {
  readonly title: string;
  /** Overdue's title is red. */
  readonly tone: "plain" | "danger";
  readonly tasks: readonly Task[];
  readonly today: string;
}) {
  const showsPoints = useModuleOn(REWARDS_MODULE_KEY);
  return (
    <Section
      title={
        <span className="flex items-baseline gap-2">
          <span className={tone === "danger" ? "text-destructive-text" : undefined}>{title}</span>
          {/* The list says how many it holds; the count is for the eye. */}
          <span aria-hidden="true" className="type-label text-subtle-foreground tabular-nums">
            {tasks.length}
          </span>
        </span>
      }
    >
      <Card padding="none">
        <ul aria-label={title} className="m-0 flex list-none flex-col p-0">
          {tasks.map((task) => (
            <li key={task.id} className="border-t border-solid border-border first:border-t-0">
              <TaskRow task={task} today={today} showsPoints={showsPoints} />
            </li>
          ))}
        </ul>
      </Card>
    </Section>
  );
}

function TasksEmpty({ empty, action }: { readonly empty: Empty; readonly action?: ReactNode }) {
  const { t } = useTranslation("tasks");
  const { icon, title, text } = empties[empty];
  return (
    <Card padding="none">
      <EmptyState icon={icon} title={t(title)} description={t(text)} action={action} />
    </Card>
  );
}

function TasksLoading() {
  const { t } = useTranslation("tasks");
  return (
    <Card padding="none">
      <LoadingState label={t("list.loading")} slowMessage={t("list.slow")} />
    </Card>
  );
}

function TasksFailed({
  retrying,
  onRetry,
}: {
  readonly retrying: boolean;
  readonly onRetry: () => void;
}) {
  const { t } = useTranslation("tasks");
  return (
    <ErrorState
      title={t("list.loadFailedTitle")}
      description={t("list.loadFailed")}
      onRetry={onRetry}
      retryLabel={t("list.retry")}
      retrying={retrying}
    />
  );
}
