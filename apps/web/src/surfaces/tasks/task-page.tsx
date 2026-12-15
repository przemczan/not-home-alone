import {
  problemTypes,
  REWARDS_MODULE_KEY,
  SEND_BACK_REASON_MAX_LENGTH,
  type DeleteScope,
  type Task,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  DescriptionList,
  Dialog,
  Icon,
  PageHeader,
  PageLayout,
  Textarea,
  useToast,
} from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  taskQuery,
  useApproveTask,
  useDeleteTask,
  useMarkTaskDone,
  useSendBackTask,
  useShareTask,
  useTask,
  useTickChecklistStep,
  type DoneOutcome,
} from "../../api/tasks.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { useModuleOn } from "../../shell/use-module-on.ts";
import { tasksPath } from "./paths.ts";
import { TaskComments } from "./task-comments.tsx";
import { TaskForm } from "./task-form.tsx";
import {
  actionErrorText,
  Assignee,
  BackLink,
  checklistProgress,
  dueText,
  PointsMark,
  PriorityBadge,
  PrivateMark,
  RepeatMark,
  useMemberNameOf,
  WaitingBadge,
} from "./task-parts.tsx";
import {
  mayApprove,
  mayDelete,
  mayEdit,
  mayMarkDone,
  mayShare,
  mayTickSteps,
  mayUndoDone,
  type TaskViewer,
} from "./task-rules.ts";
import { useTaskViewer } from "./use-task-viewer.ts";

/**
 * One task: its details and steps, and the actions the member may take on it, each shown only
 * when the server's rules allow it (task-rules.ts).
 */
export function TaskPage({ taskId }: { readonly taskId: string }) {
  const { t } = useTranslation("tasks");
  const details = useTask(taskId);
  const viewer = useTaskViewer();
  const [editing, setEditing] = useState(false);
  const backLink = <BackLink />;

  if (details.isError) {
    // A task deleted while the member looks at it, or another's private one, is not found.
    const notFound = problemTypeOf(details.error) === problemTypes.notFound;
    return (
      <PageLayout>
        {backLink}
        <Alert tone="danger">{t(notFound ? "task.notFound" : "task.loadFailed")}</Alert>
      </PageLayout>
    );
  }
  if (!details.isSuccess || viewer === undefined) {
    return <PageLayout>{backLink}</PageLayout>;
  }
  const task = details.data;

  if (editing) {
    const close = () => {
      setEditing(false);
    };
    return (
      <PageLayout width="narrow">
        <PageHeader eyebrow={backLink} title={t("form.editTitle")} />
        <TaskForm task={task} onSaved={close} onCancel={close} />
      </PageLayout>
    );
  }

  return (
    <PageLayout>
      <TaskHeading
        task={task}
        viewer={viewer}
        backLink={backLink}
        onEdit={() => {
          setEditing(true);
        }}
      />
      <DoneActions task={task} viewer={viewer} />
      <TaskFacts task={task} />
      {task.checklist.length > 0 ? <Checklist task={task} viewer={viewer} /> : null}
      <TaskComments task={task} viewer={viewer} />
    </PageLayout>
  );
}

/**
 * The title with Edit and Delete beside it, and Delete's confirmation, which asks of a recurring
 * task whether to delete this copy alone or the whole series.
 */
function TaskHeading({
  task,
  viewer,
  backLink,
  onEdit,
}: {
  readonly task: Task;
  readonly viewer: TaskViewer;
  readonly backLink: ReactNode;
  readonly onEdit: () => void;
}) {
  const { t } = useTranslation("tasks");
  const navigate = useNavigate();
  const deleteTask = useDeleteTask(task.id);
  const [confirming, setConfirming] = useState(false);
  const canEdit = mayEdit(viewer);
  const canDelete = mayDelete(viewer, task);
  const recurring = task.seriesId !== null;
  const close = () => {
    setConfirming(false);
  };
  const remove = (scope: DeleteScope) => {
    deleteTask.mutate(scope, {
      onSuccess: () => {
        void navigate({ to: tasksPath });
      },
    });
  };

  return (
    <>
      <PageHeader
        eyebrow={backLink}
        title={
          <span
            className={
              task.status === "done"
                ? "wrap-anywhere text-subtle-foreground line-through"
                : "wrap-anywhere"
            }
          >
            {task.title}
          </span>
        }
        meta={
          task.status === "waiting-for-approval" || task.private ? (
            <>
              {task.status === "waiting-for-approval" ? <WaitingBadge /> : null}
              {task.private ? <PrivateMark /> : null}
            </>
          ) : null
        }
        description={task.private ? t("task.privateHint") : undefined}
        actions={
          canEdit || canDelete ? (
            <>
              {canEdit ? (
                <Button
                  variant="secondary"
                  iconLeft={<Icon name="pencil" size={14} />}
                  onClick={onEdit}
                >
                  {t("task.edit")}
                </Button>
              ) : null}
              {canDelete ? (
                <Button
                  variant="danger-ghost"
                  iconLeft={<Icon name="trash-2" size={14} />}
                  onClick={() => {
                    deleteTask.reset();
                    setConfirming(true);
                  }}
                >
                  {t("task.delete")}
                </Button>
              ) : null}
            </>
          ) : null
        }
      />
      <Dialog
        open={confirming}
        tone="danger"
        title={t(recurring ? "task.deleteSeriesTitle" : "task.deleteTitle")}
        description={t(recurring ? "task.deleteSeriesBody" : "task.deleteBody", {
          title: task.title,
        })}
        closeLabel={t("task.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("task.cancel")}
            </Button>
            {recurring ? (
              <>
                <Button
                  variant="danger-ghost"
                  loading={deleteTask.isPending && deleteTask.variables === "this"}
                  onClick={() => {
                    remove("this");
                  }}
                >
                  {t("task.deleteThis")}
                </Button>
                <Button
                  variant="danger"
                  loading={deleteTask.isPending && deleteTask.variables === "series"}
                  onClick={() => {
                    remove("series");
                  }}
                >
                  {t("task.deleteSeries")}
                </Button>
              </>
            ) : (
              <Button
                variant="danger"
                loading={deleteTask.isPending}
                onClick={() => {
                  remove("this");
                }}
              >
                {t("task.deleteConfirm")}
              </Button>
            )}
          </>
        }
      >
        {deleteTask.isError ? (
          <Alert tone="danger">{actionErrorText(deleteTask.error, t)}</Alert>
        ) : null}
      </Dialog>
    </>
  );
}

/**
 * Done or Undo, Approve and Send back for a Parent on a waiting task, Share for the owner of a
 * private task; who marked it done and who approved it; and why a Parent sent it back while it is
 * open again.
 */
function DoneActions({ task, viewer }: { readonly task: Task; readonly viewer: TaskViewer }) {
  const { t } = useTranslation("tasks");
  const nameOf = useMemberNameOf();
  const markDone = useMarkTaskDone(task.id);
  const approve = useApproveTask(task.id);
  const announceNextCopy = useAnnounceNextCopy();
  const share = useShareTask(task.id);
  const [sendingBack, setSendingBack] = useState(false);
  const canMarkDone = mayMarkDone(viewer, task);
  const canUndo = mayUndoDone(viewer, task);
  const canApprove = mayApprove(viewer, task);
  const canShare = mayShare(viewer, task);
  const waiting = task.status === "waiting-for-approval";
  const doneBy = task.doneBy === null ? undefined : nameOf(task.doneBy);
  const approvedBy =
    task.status === "done" && task.approvedBy !== null ? nameOf(task.approvedBy) : undefined;
  const sentBack = task.status === "open" ? task.sentBack : null;
  const failed = [markDone, approve, share].find((action) => action.isError)?.error ?? undefined;
  const anyAction = canMarkDone || canUndo || canApprove || canShare;

  if (!anyAction && doneBy === undefined && sentBack === null) return null;
  return (
    <div className="flex flex-col gap-3">
      {sentBack === null ? null : <SentBackNote sentBack={sentBack} />}
      {doneBy === undefined ? null : (
        <p className="m-0 inline-flex items-center gap-1.5 type-body text-muted-foreground">
          <Icon
            name={waiting ? "circle-dot" : "circle-check"}
            size={16}
            className={waiting ? "text-warning-foreground" : "text-success-foreground"}
          />
          {t(waiting ? "task.waitingHint" : "task.doneBy", { name: doneBy })}
        </p>
      )}
      {approvedBy === undefined ? null : (
        <p className="m-0 type-body-sm text-subtle-foreground">
          {t("task.approvedBy", { name: approvedBy })}
        </p>
      )}
      {anyAction ? (
        <div className="flex flex-wrap gap-3">
          {canApprove ? (
            <>
              <Button
                iconLeft={<Icon name="check" size={14} />}
                loading={approve.isPending}
                onClick={() => {
                  approve.mutate();
                }}
              >
                {t("task.approve")}
              </Button>
              <Button
                variant="secondary"
                iconLeft={<Icon name="arrow-left" size={14} />}
                onClick={() => {
                  setSendingBack(true);
                }}
              >
                {t("task.sendBack")}
              </Button>
            </>
          ) : null}
          {canMarkDone ? (
            <Button
              iconLeft={<Icon name="check" size={14} />}
              loading={markDone.isPending}
              onClick={() => {
                markDone.mutate(true, { onSuccess: announceNextCopy });
              }}
            >
              {t("task.markDone")}
            </Button>
          ) : null}
          {canUndo ? (
            <Button
              variant="secondary"
              iconLeft={<Icon name="undo-2" size={14} />}
              loading={markDone.isPending}
              onClick={() => {
                markDone.mutate(false, { onSuccess: announceNextCopy });
              }}
            >
              {t("task.undoDone")}
            </Button>
          ) : null}
          {canShare ? (
            <Button
              variant="secondary"
              iconLeft={<Icon name="share-2" size={14} />}
              loading={share.isPending}
              onClick={() => {
                share.mutate();
              }}
            >
              {t("task.share")}
            </Button>
          ) : null}
        </div>
      ) : null}
      {failed === undefined ? null : <Alert tone="danger">{actionErrorText(failed, t)}</Alert>}
      <SendBackDialog
        task={task}
        open={sendingBack}
        onClose={() => {
          setSendingBack(false);
        }}
      />
    </div>
  );
}

/** Why a Parent sent the task back, shown while it is open again. */
function SentBackNote({ sentBack }: { readonly sentBack: NonNullable<Task["sentBack"]> }) {
  const { t } = useTranslation("tasks");
  const nameOf = useMemberNameOf();
  const by = nameOf(sentBack.by);
  return (
    <Alert
      tone="warning"
      title={by === undefined ? t("task.sentBack") : t("task.sentBackBy", { name: by })}
    >
      <span className="whitespace-pre-wrap wrap-anywhere">{sentBack.reason}</span>
    </Alert>
  );
}

/** Asks a Parent why the task goes back, 1–200 characters, then sends it back. */
function SendBackDialog({
  task,
  open,
  onClose,
}: {
  readonly task: Task;
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("tasks");
  const formId = useId();
  const sendBack = useSendBackTask(task.id);
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const missing = reason.trim() === "";
  const close = () => {
    setReason("");
    setChecked(false);
    sendBack.reset();
    onClose();
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (missing || sendBack.isPending) return;
    sendBack.mutate(reason.trim(), { onSuccess: close });
  }

  return (
    <Dialog
      open={open}
      title={t("task.sendBackTitle")}
      description={t("task.sendBackBody", { title: task.title })}
      closeLabel={t("task.close")}
      onClose={close}
      actions={
        <>
          <Button variant="secondary" onClick={close}>
            {t("task.cancel")}
          </Button>
          <Button type="submit" form={formId} loading={sendBack.isPending}>
            {t("task.sendBackConfirm")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Textarea
          label={t("task.sendBackReason")}
          rows={3}
          required
          maxLength={SEND_BACK_REASON_MAX_LENGTH}
          hint={t("task.sendBackReasonHint", { max: SEND_BACK_REASON_MAX_LENGTH })}
          {...(checked && missing ? { error: t("task.sendBackReasonRequired") } : {})}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
        {sendBack.isError ? (
          <Alert tone="danger">{actionErrorText(sendBack.error, t)}</Alert>
        ) : null}
      </form>
    </Dialog>
  );
}

/**
 * Tells what became of a recurring task's next copy: when marking done made one, its due date;
 * when an undo kept one, as someone had changed it, that it is still on the list.
 */
function useAnnounceNextCopy(): (outcome: DoneOutcome) => void {
  const { t, i18n } = useTranslation("tasks");
  const toast = useToast();
  const queryClient = useQueryClient();

  async function announceMade(nextTaskId: string) {
    // The copy is made all the same; without it loaded, the toast goes without its due date.
    const next = await queryClient.fetchQuery(taskQuery(nextTaskId)).catch(() => undefined);
    toast.show({
      tone: "success",
      title: t("task.nextCopyMade"),
      description: next === undefined ? undefined : dueText(next, t, i18n.language),
    });
  }

  return (outcome) => {
    if (outcome.done) {
      if (outcome.nextTaskId !== null) void announceMade(outcome.nextTaskId);
    } else if (outcome.nextTask === "kept") {
      toast.show({
        tone: "info",
        title: t("task.nextCopyKept"),
        description: t("task.nextCopyKeptBody"),
      });
    }
  };
}

/**
 * Whom it is for, its category, priority, due date, points while the member may use Rewards, and
 * repeat, who made it, and its description.
 */
function TaskFacts({ task }: { readonly task: Task }) {
  const { t, i18n } = useTranslation("tasks");
  const rewardsOn = useModuleOn(REWARDS_MODULE_KEY);
  const nameOf = useMemberNameOf();
  const madeBy = nameOf(task.ownerId);

  return (
    <Card>
      <div className="flex flex-col gap-4">
        {task.description === "" ? null : (
          <p className="m-0 type-body whitespace-pre-wrap text-foreground wrap-anywhere">
            {task.description}
          </p>
        )}
        <DescriptionList
          items={[
            { label: t("task.givenTo"), value: <Assignee assigneeId={task.assigneeId} /> },
            { label: t("task.category"), value: t(`categories.${task.category}`) },
            { label: t("task.priority"), value: <PriorityBadge priority={task.priority} /> },
            { label: t("task.dueLabel"), value: dueText(task, t, i18n.language) },
            ...(rewardsOn && task.points > 0
              ? [{ label: t("task.pointsLabel"), value: <PointsMark points={task.points} /> }]
              : []),
            ...(task.repeat === null
              ? []
              : [{ label: t("task.repeatLabel"), value: <RepeatMark repeat={task.repeat} /> }]),
          ]}
        />
        {madeBy === undefined ? null : (
          <p className="m-0 type-body-sm text-subtle-foreground">
            {t("task.madeBy", { name: madeBy })}
          </p>
        )}
      </div>
    </Card>
  );
}

/** The steps to tick, by whoever may: the task's assignee, or a member with edit. */
function Checklist({ task, viewer }: { readonly task: Task; readonly viewer: TaskViewer }) {
  const { t } = useTranslation("tasks");
  const headingId = useId();
  const tick = useTickChecklistStep(task.id);
  const canTick = mayTickSteps(viewer, task);

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={headingId} className="m-0 type-section-title text-foreground">
          {t("task.checklist")}
        </h2>
        <span className="type-body-sm text-subtle-foreground">{checklistProgress(task, t)}</span>
      </div>
      <Card padding="none">
        <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
          {task.checklist.map((step) => (
            <li key={step.id} className="border-t border-solid border-border first:border-t-0">
              <Checkbox
                checked={step.ticked}
                disabled={!canTick || tick.isPending}
                onChange={(checked) => {
                  tick.mutate({ stepId: step.id, ticked: checked });
                }}
                label={
                  <span
                    className={
                      step.ticked
                        ? "wrap-anywhere text-subtle-foreground line-through"
                        : "wrap-anywhere"
                    }
                  >
                    {step.text}
                  </span>
                }
                className="flex min-h-row w-full gap-3 px-4 py-2.5"
              />
            </li>
          ))}
        </ul>
      </Card>
      {tick.isError ? <Alert tone="danger">{actionErrorText(tick.error, t)}</Alert> : null}
    </section>
  );
}
