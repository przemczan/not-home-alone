import type { Task } from "@nothomealone/contracts";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useSession } from "../../api/session.ts";
import { useTasks } from "../../api/tasks.ts";
import {
  TodayCardFrame,
  TodayCardList,
  TodayCardRow,
  todayCardState,
} from "../../shell/today-card.tsx";
import type { TodayCardProps } from "../../shell/surfaces.ts";
import { taskPath, tasksPath } from "./paths.ts";
import { dueGroupOf } from "./task-groups.ts";
import { PrivateMark, shortDay, shortTime, useFamilyToday } from "./task-parts.tsx";
import { dueTodayOrOverdue } from "./today-tasks.ts";

/** How many tasks the card lists; the rest are counted in its footer. */
const SHOWN_TASKS = 5;

/**
 * When a task on the card is due: "Overdue · Mon, 14 Dec", "Today · 18:00" or "Today". The day
 * and time are the family's wall clock, read as they are, as the tasks pages read them.
 */
function dueLine(
  task: Pick<Task, "dueTime"> & { readonly dueDate: string },
  today: string,
  t: TFunction<"tasks">,
  language: string,
): { readonly text: string; readonly overdue: boolean } {
  if (dueGroupOf(task, today) === "overdue") {
    return {
      text: t("today.overdue", { date: shortDay(task.dueDate, today, language) }),
      overdue: true,
    };
  }
  return {
    text:
      task.dueTime === null
        ? t("today.dueToday")
        : t("today.dueTodayAt", { time: shortTime(task.dueDate, task.dueTime, language) }),
    overdue: false,
  };
}

/**
 * Tasks' card on Today (docs/modules/spec.md#today-cards): the member's open tasks and Anyone's
 * that are overdue or due today, overdue first, each opening the task, up to five with the rest
 * counted in a link to the tasks. It reads the All view's query, so the tasks pages, the card and
 * the module's live events share one copy, and counts today as the pages do, in the family's zone.
 */
export function TasksTodayCard({ module }: TodayCardProps) {
  const { t, i18n } = useTranslation("tasks");
  const session = useSession();
  const tasks = useTasks("all");
  const today = useFamilyToday();
  const memberId = session.data?.signedIn === true ? session.data.member.id : undefined;
  const due =
    tasks.data === undefined || memberId === undefined
      ? undefined
      : dueTodayOrOverdue(tasks.data.tasks, memberId, today);
  const shown = due?.slice(0, SHOWN_TASKS) ?? [];
  const more = due === undefined ? 0 : due.length - shown.length;

  return (
    <TodayCardFrame
      module={module}
      title={t("today.title")}
      state={todayCardState(tasks, due !== undefined, due?.length === 0)}
      error={tasks.error}
      onRetry={() => void tasks.refetch()}
      retrying={tasks.isFetching}
      emptyTitle={t("today.none")}
      footer={more > 0 ? { label: t("today.more", { count: more }), href: tasksPath } : undefined}
    >
      <TodayCardList label={t("today.listLabel")}>
        {shown.map((task) => {
          const when = dueLine(task, today, t, i18n.language);
          return (
            <TodayCardRow
              key={task.id}
              href={taskPath(task.id)}
              title={
                task.private ? (
                  <>
                    {task.title} <PrivateMark compact />
                  </>
                ) : (
                  task.title
                )
              }
              subLine={
                <>
                  <span className={when.overdue ? "text-destructive-text" : ""}>{when.text}</span>{" "}
                  <span>{task.assigneeId === null ? t("today.anyone") : t("today.you")}</span>
                </>
              }
            />
          );
        })}
      </TodayCardList>
    </TodayCardFrame>
  );
}
