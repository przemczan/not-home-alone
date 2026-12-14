import {
  problemTypes,
  type Task,
  type TaskPriority,
  type TaskRepeat,
} from "@nothomealone/contracts";
import { Avatar, Badge, Icon } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { memberName } from "../../shell/member-name.ts";
import { tasksPath } from "./paths.ts";
import { formatDay, localDate, repeatSummary } from "../../shell/repeat/repeat-summary.ts";

/**
 * When the task is due, as the language writes it: "Due 14 Dec 2026", or with its time; undefined
 * for none. The day and time are the family's wall clock, so they are read as they are, never
 * moved between time zones.
 */
export function dueText(
  task: Pick<Task, "dueDate" | "dueTime">,
  t: TFunction<"tasks">,
  language: string,
): string | undefined {
  if (task.dueDate === null) return undefined;
  const date = formatDay(task.dueDate, language);
  if (task.dueTime === null) return t("task.due", { date });
  const [hours = 0, minutes = 0] = task.dueTime.split(":").map(Number);
  const at = localDate(task.dueDate);
  at.setHours(hours, minutes);
  const time = new Intl.DateTimeFormat(language, { timeStyle: "short" }).format(at);
  return t("task.dueAt", { date, time });
}

/** How many of the checklist's steps are ticked, "2 of 5 steps"; undefined without a checklist. */
export function checklistProgress(
  task: Pick<Task, "checklist">,
  t: TFunction<"tasks">,
): string | undefined {
  if (task.checklist.length === 0) return undefined;
  const ticked = task.checklist.filter((step) => step.ticked).length;
  return t("task.checklistProgress", { ticked, total: task.checklist.length });
}

/**
 * The words for an error of a task's action: the task changed meanwhile, only a Parent may, a
 * reason the common words name, or "didn't work".
 */
export function actionErrorText(error: unknown, t: TFunction<"tasks">): string {
  const type = problemTypeOf(error);
  if (type === problemTypes.taskStateChanged) return t("task.stateChanged");
  if (type === problemTypes.forbidden) return t("task.forbidden");
  const key = commonErrorKey(error);
  return key === "errors.generic" ? t("task.actionFailed") : t(key, { ns: "common" });
}

/** High priority stands out; low and medium don't, as most tasks are medium. */
const priorityTones = { low: "neutral", medium: "neutral", high: "warning" } as const;

/** The task's priority as a chip that says it in words: "High priority". */
export function PriorityBadge({ priority }: { readonly priority: TaskPriority }) {
  const { t } = useTranslation("tasks");
  return (
    <Badge tone={priorityTones[priority]} size="sm">
      {t("task.priorityLevel", { priority: t(`priorities.${priority}`) })}
    </Badge>
  );
}

/** "Waiting for approval" on a task a Child marked done, until a Parent approves it. */
export function WaitingBadge() {
  const { t } = useTranslation("tasks");
  return (
    <Badge tone="warning" size="sm">
      {t("statuses.waiting-for-approval")}
    </Badge>
  );
}

/** How many points the task gives: "10 points". */
export function PointsMark({ points }: { readonly points: number }) {
  const { t } = useTranslation("tasks");
  return <span>{t("task.points", { points, count: points })}</span>;
}

/** The lock and "Private", which only the task's owner ever sees. */
export function PrivateMark() {
  const { t } = useTranslation("tasks");
  return (
    <span className="inline-flex items-center gap-1 type-body-sm text-muted-foreground">
      <Icon name="lock" size={14} />
      {t("task.private")}
    </span>
  );
}

/** The repeat icon and how the task repeats: "Every 2 weeks on Mon, Thu". */
export function RepeatMark({ repeat }: { readonly repeat: TaskRepeat }) {
  const { t, i18n } = useTranslation("common");
  return (
    <span className="inline-flex items-center gap-1">
      <Icon name="repeat" size={14} />
      {repeatSummary(repeat, t, i18n.language)}
    </span>
  );
}

/** The name a member who did something shows under, once the members load. */
export function useMemberNameOf(): (memberId: string) => string | undefined {
  const { t } = useTranslation("tasks");
  const members = useMembers();
  return (memberId) => {
    // A name not found before the members load isn't one who left.
    if (!members.isSuccess) return undefined;
    const member = members.data.members.find((candidate) => candidate.id === memberId);
    return member === undefined ? t("task.unknownMember") : memberName(member, t);
  };
}

/**
 * Whom the task is given to: their avatar in their member colour and their name, marked removed
 * once they left, or "Anyone".
 */
export function Assignee({ assigneeId }: { readonly assigneeId: string | null }) {
  const { t } = useTranslation("tasks");
  const members = useMembers();
  if (assigneeId === null) {
    return (
      <span className="inline-flex min-w-0 items-center gap-2 type-body-sm text-muted-foreground">
        <span className="grid size-6 flex-none place-items-center rounded-full bg-muted text-subtle-foreground">
          <Icon name="users" size={14} />
        </span>
        {t("task.anyone")}
      </span>
    );
  }
  if (!members.isSuccess) return null;
  const member = members.data.members.find((candidate) => candidate.id === assigneeId);
  return (
    <span className="inline-flex min-w-0 items-center gap-2 type-body-sm text-muted-foreground">
      {member === undefined ? null : (
        // The name beside it says who it is; the avatar is decoration here.
        <span aria-hidden="true" className="grid flex-none">
          <Avatar
            name={member.displayName}
            color={member.colour}
            size="sm"
            {...(member.avatarUrl === null ? {} : { src: member.avatarUrl })}
          />
        </span>
      )}
      <span className="min-w-0 wrap-anywhere">
        {member === undefined ? t("task.unknownMember") : memberName(member, t)}
      </span>
    </span>
  );
}

/** Back to the tasks: a 44px-high link with an arrow. */
export function BackLink() {
  const { t } = useTranslation("tasks");
  return (
    <Link
      to={tasksPath}
      className="inline-flex min-h-control-md items-center gap-1.5 type-label text-muted-foreground no-underline hover:text-foreground focus-visible:shadow-focus"
    >
      <Icon name="arrow-left" size={16} />
      {t("task.backToTasks")}
    </Link>
  );
}
