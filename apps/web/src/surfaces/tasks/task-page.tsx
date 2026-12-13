import { problemTypes, type Task } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  DescriptionList,
  Dialog,
  Icon,
  PageHeader,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useDeleteTask,
  useMarkTaskDone,
  useShareTask,
  useTask,
  useTickChecklistStep,
} from "../../api/tasks.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { tasksPath } from "./paths.ts";
import { TaskForm } from "./task-form.tsx";
import {
  actionErrorText,
  Assignee,
  BackLink,
  checklistProgress,
  dueText,
  PriorityBadge,
  PrivateMark,
  useMemberNameOf,
} from "./task-parts.tsx";
import {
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
      <div className="flex min-w-0 flex-col gap-4">
        {backLink}
        <Alert tone="danger">{t(notFound ? "task.notFound" : "task.loadFailed")}</Alert>
      </div>
    );
  }
  if (!details.isSuccess || viewer === undefined) return backLink;
  const task = details.data;

  if (editing) {
    const close = () => {
      setEditing(false);
    };
    return (
      <div className="flex min-w-0 flex-col gap-6">
        <PageHeader eyebrow={backLink} title={t("form.editTitle")} />
        <TaskForm task={task} onSaved={close} onCancel={close} />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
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
    </div>
  );
}

/** The title with Edit and Delete beside it, and Delete's confirmation. */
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

  return (
    <>
      <PageHeader
        eyebrow={backLink}
        title={
          <span
            className={
              task.status === "done" ? "wrap-anywhere text-fg-3 line-through" : "wrap-anywhere"
            }
          >
            {task.title}
          </span>
        }
        meta={task.private ? <PrivateMark /> : null}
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
        title={t("task.deleteTitle")}
        description={t("task.deleteBody", { title: task.title })}
        closeLabel={t("task.close")}
        onClose={() => {
          setConfirming(false);
        }}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setConfirming(false);
              }}
            >
              {t("task.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={deleteTask.isPending}
              onClick={() => {
                deleteTask.mutate(undefined, {
                  onSuccess: () => {
                    void navigate({ to: tasksPath });
                  },
                });
              }}
            >
              {t("task.deleteConfirm")}
            </Button>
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

/** Done or Undo, Share for the owner of a private task, and who marked it done. */
function DoneActions({ task, viewer }: { readonly task: Task; readonly viewer: TaskViewer }) {
  const { t } = useTranslation("tasks");
  const nameOf = useMemberNameOf();
  const markDone = useMarkTaskDone(task.id);
  const share = useShareTask(task.id);
  const canMarkDone = mayMarkDone(viewer, task);
  const canUndo = mayUndoDone(viewer, task);
  const canShare = mayShare(viewer, task);
  const doneBy = task.doneBy === null ? undefined : nameOf(task.doneBy);
  const failed = markDone.isError ? markDone.error : share.isError ? share.error : undefined;

  if (!canMarkDone && !canUndo && !canShare && doneBy === undefined) return null;
  return (
    <div className="flex flex-col gap-3">
      {doneBy === undefined ? null : (
        <p className="m-0 inline-flex items-center gap-1.5 type-body text-fg-2">
          <Icon name="circle-check" size={16} className="text-success-fg" />
          {t("task.doneBy", { name: doneBy })}
        </p>
      )}
      {canMarkDone || canUndo || canShare ? (
        <div className="flex flex-wrap gap-3">
          {canMarkDone ? (
            <Button
              iconLeft={<Icon name="check" size={14} />}
              loading={markDone.isPending}
              onClick={() => {
                markDone.mutate(true);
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
                markDone.mutate(false);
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
    </div>
  );
}

/** Whom it is for, its category, priority and due date, who made it, and its description. */
function TaskFacts({ task }: { readonly task: Task }) {
  const { t, i18n } = useTranslation("tasks");
  const nameOf = useMemberNameOf();
  const madeBy = nameOf(task.ownerId);

  return (
    <Card>
      <div className="flex flex-col gap-4">
        {task.description === "" ? null : (
          <p className="m-0 type-body whitespace-pre-wrap text-fg-1 wrap-anywhere">
            {task.description}
          </p>
        )}
        <DescriptionList
          items={[
            { label: t("task.givenTo"), value: <Assignee assigneeId={task.assigneeId} /> },
            { label: t("task.category"), value: t(`categories.${task.category}`) },
            { label: t("task.priority"), value: <PriorityBadge priority={task.priority} /> },
            { label: t("task.dueLabel"), value: dueText(task, t, i18n.language) },
          ]}
        />
        {madeBy === undefined ? null : (
          <p className="m-0 type-body-sm text-fg-3">{t("task.madeBy", { name: madeBy })}</p>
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
        <h2 id={headingId} className="m-0 type-section-title text-fg-1">
          {t("task.checklist")}
        </h2>
        <span className="type-body-sm text-fg-3">{checklistProgress(task, t)}</span>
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
                      step.ticked ? "wrap-anywhere text-fg-3 line-through" : "wrap-anywhere"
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
