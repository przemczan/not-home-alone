import {
  problemTypes,
  shownMemberColour,
  type Task,
  type TaskRepeat,
} from "@nothomealone/contracts";
import { Avatar, Badge, Icon } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { BackLink as ShellBackLink } from "../../shell/back-link.tsx";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { memberName } from "../../shell/member-name.ts";
import { formatDay, localDate, repeatSummary } from "../../shell/repeat/repeat-summary.ts";
import { taskPath, tasksPath } from "./paths.ts";
import { dueGroupOf, todayIn } from "./task-groups.ts";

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

/** The largest unit first that a moment ago is counted in, with the seconds in it. */
const sinceUnits = [
  ["day", 86_400],
  ["hour", 3600],
  ["minute", 60],
] as const;

/**
 * How long ago a moment was, as the language says it: "12 minutes ago", "yesterday", "now" under
 * a minute.
 */
export function sinceText(iso: string, language: string): string {
  const seconds = (Date.parse(iso) - Date.now()) / 1000;
  const format = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  for (const [unit, size] of sinceUnits) {
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  }
  return format.format(0, "second");
}

/** "Waiting for approval" on a task a Child marked done, until a Parent approves it. */
export function WaitingBadge() {
  const { t } = useTranslation("tasks");
  return (
    <Badge tone="info" size="sm" icon={<Icon name="hourglass" size={14} />}>
      {t("statuses.waiting-for-approval")}
    </Badge>
  );
}

/**
 * How many points the task gives: "10 points"; `compact`, a pill with a star and the number, which
 * still says "10 points" to a screen reader.
 */
export function PointsMark({
  points,
  compact = false,
}: {
  readonly points: number;
  readonly compact?: boolean;
}) {
  const { t } = useTranslation("tasks");
  const text = t("task.points", { points, count: points });
  if (!compact) return <span>{text}</span>;
  return (
    <span className="inline-flex h-6.5 flex-none items-center gap-1 rounded-full bg-warning-subtle pr-2.5 pl-2 type-body-sm font-semibold whitespace-nowrap text-warning-foreground tabular-nums">
      <Icon name="star" size={14} color="var(--nha-warning)" className="fill-warning" />
      <span aria-hidden="true">{points}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

/**
 * The lock and "Private", which only the task's owner ever sees; `compact`, the lock alone, still
 * named "Private".
 */
export function PrivateMark({ compact = false }: { readonly compact?: boolean }) {
  const { t } = useTranslation("tasks");
  if (compact) {
    return (
      <span className="inline-flex text-muted-foreground">
        <Icon name="lock" size={14} />
        <span className="sr-only">{t("task.private")}</span>
      </span>
    );
  }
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
 * once they left, or "Anyone". `nameHiddenOnPhones` leaves the avatar alone under 768px, the name
 * still read out.
 */
export function Assignee({
  assigneeId,
  nameHiddenOnPhones = false,
}: {
  readonly assigneeId: string | null;
  readonly nameHiddenOnPhones?: boolean;
}) {
  const { t } = useTranslation("tasks");
  const members = useMembers();
  const nameClass = nameHiddenOnPhones ? "max-md:sr-only" : "";
  if (assigneeId === null) {
    return (
      <span className="inline-flex min-w-0 items-center gap-2 type-body-sm text-muted-foreground">
        {/* Dashed: an avatar nobody fills yet. */}
        <span className="grid size-6 flex-none place-items-center rounded-full border border-dashed border-border-strong text-subtle-foreground">
          <Icon name="user" size={14} />
        </span>
        <span className={nameClass}>{t("task.anyone")}</span>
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
            color={shownMemberColour(member)}
            size="sm"
            {...(member.avatarUrl === null ? {} : { src: member.avatarUrl })}
          />
        </span>
      )}
      <span className={`min-w-0 wrap-anywhere ${nameClass}`}>
        {member === undefined ? t("task.unknownMember") : memberName(member, t)}
      </span>
    </span>
  );
}

/** Back to the tasks: the shell's 44px back button. */
export function BackLink() {
  const { t } = useTranslation("tasks");
  return <ShellBackLink to={tasksPath} label={t("task.backToTasks")} />;
}

const MINUTE_MS = 60_000;

/**
 * Today in the family's time zone, which the list groups the tasks by, the rows read their due
 * dates against and Today's card picks its tasks by; the device's until the session loads. It is
 * read again every minute, so a screen left open moves on to the next day at the family's
 * midnight, and the pages and the card never disagree about which day it is.
 */
export function useFamilyToday(): string {
  const session = useSession();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, MINUTE_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  return todayIn(session.data?.signedIn === true ? session.data.family.timeZone : undefined, now);
}

/** A day short, "Thu, Dec 17", with its year only when it isn't this year's. */
export function shortDay(day: string, today: string, language: string): string {
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat(language, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(localDate(day));
}

/** A `HH:MM` wall-clock time as the language writes it. */
export function shortTime(day: string, time: string, language: string): string {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  const at = localDate(day);
  at.setHours(hours, minutes);
  return new Intl.DateTimeFormat(language, { timeStyle: "short" }).format(at);
}

/**
 * When a row's task is due, against today: "Today, 18:00", "Thu, Dec 17", and whether it is
 * overdue; undefined for no due date.
 */
export function rowDue(
  task: Pick<Task, "dueDate" | "dueTime" | "status">,
  today: string,
  t: TFunction<"tasks">,
  language: string,
): { readonly text: string; readonly overdue: boolean } | undefined {
  if (task.dueDate === null) return undefined;
  const time = task.dueTime === null ? undefined : shortTime(task.dueDate, task.dueTime, language);
  const group = dueGroupOf(task, today);
  if (group === "today") {
    return {
      text: time === undefined ? t("row.today") : t("row.todayAt", { time }),
      overdue: false,
    };
  }
  const date = shortDay(task.dueDate, today, language);
  const when = time === undefined ? date : t("row.dateAt", { date, time });
  // A done task is never late any more.
  const overdue = group === "overdue" && task.status !== "done";
  return { text: overdue ? t("row.overdue", { date: when }) : when, overdue };
}

/** "High" on a high-priority task; the others say nothing, as most tasks are medium. */
function HighFlag() {
  const { t } = useTranslation("tasks");
  return (
    <Badge tone="danger" size="sm" icon={<Icon name="flag" size={14} />}>
      {t("priorities.high")}
    </Badge>
  );
}

/**
 * A task in the list, the whole row its link, whose name starts with the title: the title with
 * Waiting for approval, the lock and High; under it the category, how it repeats and its steps;
 * then when it is due (overdue in red), whom it is given to and, while the family uses Rewards
 * (`showsPoints`), its points. Under 768px the due date joins the line under the title.
 */
export function TaskRow({
  task,
  today,
  showsPoints,
}: {
  readonly task: Task;
  /** Today in the family's time zone, `YYYY-MM-DD`. */
  readonly today: string;
  readonly showsPoints: boolean;
}) {
  const { t, i18n } = useTranslation("tasks");
  const due = rowDue(task, today, t, i18n.language);
  const progress = checklistProgress(task, t);
  const done = task.status === "done";
  const dueTone = due?.overdue === true ? "text-destructive-text" : "";

  return (
    <Link
      to={taskPath(task.id)}
      className="flex min-h-row items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-accent focus-ring-inset"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className={
              done
                ? "type-body font-semibold wrap-anywhere text-subtle-foreground line-through"
                : "type-body font-semibold wrap-anywhere"
            }
          >
            {task.title}
          </span>{" "}
          {task.status === "waiting-for-approval" ? (
            <>
              <WaitingBadge />{" "}
            </>
          ) : null}
          {task.private ? (
            <>
              <PrivateMark compact />{" "}
            </>
          ) : null}
          {task.priority === "high" ? <HighFlag /> : null}
        </span>{" "}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 type-body-sm text-subtle-foreground">
          {due === undefined ? null : (
            <>
              <span className={`md:hidden ${dueTone}`}>{due.text}</span>{" "}
            </>
          )}
          <span>{t(`categories.${task.category}`)}</span>{" "}
          {task.repeat === null ? null : (
            <>
              <RepeatMark repeat={task.repeat} />{" "}
            </>
          )}
          {progress === undefined ? null : (
            <span className="inline-flex items-center gap-1">
              <Icon name="list-checks" size={14} />
              {progress}
            </span>
          )}
        </span>
      </span>{" "}
      <span
        className={`inline-flex w-40 flex-none items-center gap-1.5 type-body-sm max-md:hidden ${
          due === undefined ? "text-subtle-foreground" : dueTone || "text-muted-foreground"
        }`}
      >
        {due === undefined ? (
          t("row.noDate")
        ) : (
          <>
            <Icon name={due.overdue ? "circle-alert" : "calendar"} size={14} />
            {due.text}
          </>
        )}
      </span>{" "}
      {/* Under 768px the avatar alone stands over the points, so the title keeps the width. */}
      <span className="flex flex-none items-center gap-3 max-md:flex-col max-md:items-end max-md:gap-1.5 md:w-48">
        <span className="min-w-0 md:flex-1">
          <Assignee assigneeId={task.assigneeId} nameHiddenOnPhones />
        </span>
        {showsPoints && task.points > 0 ? <PointsMark points={task.points} compact /> : null}
      </span>
      <Icon
        name="chevron-right"
        size={16}
        className="flex-none text-subtle-foreground max-md:hidden"
      />
    </Link>
  );
}
