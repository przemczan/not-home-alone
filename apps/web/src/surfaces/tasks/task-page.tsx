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
  cn,
  DescriptionList,
  Dialog,
  FormDialog,
  Icon,
  IconButton,
  Menu,
  PageHeader,
  PageLayout,
  ProgressBar,
  Section,
  Textarea,
  useMediaQuery,
  useToast,
  type MenuItem,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useDeleteTask, useSendBackTask, useTask, useTickChecklistStep } from "../../api/tasks.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { useItemActions } from "../../shell/item-actions/use-item-actions.tsx";
import { MadeThroughLines } from "../../shell/made-through.tsx";
import { SIDE_BAR_QUERY } from "../../shell/side-bar-query.ts";
import { useModuleOn } from "../../shell/use-module-on.ts";
import { tasksPath } from "./paths.ts";
import { TaskComments } from "./task-comments.tsx";
import { TaskForm } from "./task-form.tsx";
import {
  actionErrorText,
  Assignee,
  BackLink,
  checklistProgress,
  PointsMark,
  PrivateMark,
  RepeatMark,
  rowDue,
  sinceText,
  useFamilyToday,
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
import { useTaskActions, type TaskActions } from "./use-task-actions.tsx";
import { useTaskViewer } from "./use-task-viewer.ts";

/**
 * One task: its details and steps, and the actions the member may take on it, each shown only
 * when the server's rules allow it (task-rules.ts).
 */
export function TaskPage({ taskId }: { readonly taskId: string }) {
  const { t } = useTranslation("tasks");
  const details = useTask(taskId);
  const viewer = useTaskViewer();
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
  return <TaskDetails task={details.data} viewer={viewer} />;
}

/** The dialog open over the page, if any. */
type Opened = "edit" | "delete" | "send-back" | undefined;

/**
 * The page (docs/tasks/redesign-mockup.html › Task page): from 1024px the task's own work on the
 * left, Approval, then Checklist and Comments, and Details in a 328px column on the right; below,
 * one column in the order things get done: Approval, Details, Checklist, Comments. The DOM follows
 * that order, so a screen reader and the keyboard read it as a phone shows it; the wide grid only
 * places Details beside the rest.
 */
function TaskDetails({ task, viewer }: { readonly task: Task; readonly viewer: TaskViewer }) {
  const { t } = useTranslation("tasks");
  const toast = useToast();
  const actions = useTaskActions(task, viewer);
  const [opened, setOpened] = useState<Opened>(undefined);
  const close = () => {
    setOpened(undefined);
  };
  const waiting = task.status === "waiting-for-approval";
  const sentBack = task.status === "open" ? task.sentBack : null;
  // What leads the page, the one thing to do with it or why it is open again.
  const lead = waiting ? (
    <ApprovalCard
      task={task}
      viewer={viewer}
      actions={actions}
      onSendBack={() => {
        setOpened("send-back");
      }}
    />
  ) : sentBack === null ? null : (
    <SentBackNote sentBack={sentBack} />
  );

  return (
    <PageLayout>
      <TaskHeader
        task={task}
        viewer={viewer}
        actions={actions}
        onOpen={(dialog) => {
          setOpened(dialog);
        }}
      />
      {actions.error === undefined ? null : (
        <Alert tone="danger">{actionErrorText(actions.error, t)}</Alert>
      )}
      <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-with-aside lg:gap-8">
        {lead === null ? null : <div className="min-w-0 lg:col-start-1">{lead}</div>}
        <TaskFacts
          task={task}
          // Beside the lead and the rest; spanning a row that isn't there would leave a gap.
          className={cn("lg:col-start-2 lg:row-start-1", lead !== null && "lg:row-span-2")}
        />
        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:gap-8">
          {task.checklist.length > 0 ? <Checklist task={task} viewer={viewer} /> : null}
          <TaskComments task={task} viewer={viewer} />
        </div>
      </div>
      {opened === "edit" ? (
        <TaskForm
          task={task}
          onSaved={() => {
            close();
            toast.show({ tone: "success", title: t("toast.saved") });
          }}
          onClose={close}
        />
      ) : null}
      {opened === "send-back" ? <SendBackDialog task={task} onClose={close} /> : null}
      <DeleteDialog task={task} open={opened === "delete"} onClose={close} />
    </PageLayout>
  );
}

/**
 * The title with its state, and the member's actions: Mark done, the one primary, while it is
 * open; Edit, an icon under 768px; and the ⋯ menu with Share with the family, Undo done and Delete.
 */
function TaskHeader({
  task,
  viewer,
  actions,
  onOpen,
}: {
  readonly task: Task;
  readonly viewer: TaskViewer;
  readonly actions: TaskActions;
  readonly onOpen: (dialog: "edit" | "delete") => void;
}) {
  const { t } = useTranslation("tasks");
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  const canMarkDone = mayMarkDone(viewer, task);
  const canEdit = mayEdit(viewer);
  const edit = () => {
    onOpen("edit");
  };

  return (
    <PageHeader
      back={<BackLink />}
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
      // Under the title rather than beside it, so a phone's narrow title row keeps the title.
      details={
        task.status === "waiting-for-approval" || task.private ? (
          <div className="flex flex-wrap items-center gap-2">
            {task.status === "waiting-for-approval" ? <WaitingBadge /> : null}
            {task.private ? <PrivateMark /> : null}
          </div>
        ) : null
      }
      description={task.private ? t("task.privateHint") : undefined}
      actions={
        <>
          {canMarkDone ? (
            <Button
              iconLeft={<Icon name="check" size={14} />}
              loading={actions.marking}
              onClick={actions.markDone}
            >
              {t("task.markDone")}
            </Button>
          ) : null}
          {canEdit ? (
            wide ? (
              <Button
                variant="secondary"
                iconLeft={<Icon name="pencil" size={14} />}
                onClick={edit}
              >
                {t("task.edit")}
              </Button>
            ) : (
              <IconButton
                variant="secondary"
                label={t("task.edit")}
                icon={<Icon name="pencil" size={16} />}
                onClick={edit}
              />
            )
          ) : null}
          <TaskMenu
            task={task}
            viewer={viewer}
            actions={actions}
            onDelete={() => {
              onOpen("delete");
            }}
          />
        </>
      }
    />
  );
}

/**
 * The ⋯ menu, shown while it holds something: Share with the family for the owner of a private
 * task, Undo done where the Approval card doesn't offer Undo itself, other modules' actions on a
 * shared task, such as Send to chat, and Delete.
 */
function TaskMenu({
  task,
  viewer,
  actions,
  onDelete,
}: {
  readonly task: Task;
  readonly viewer: TaskViewer;
  readonly actions: TaskActions;
  readonly onDelete: () => void;
}) {
  const { t } = useTranslation("tasks");
  const canUndo = mayUndoDone(viewer, task) && !approvalOffersUndo(viewer, task);
  const itemActions = useItemActions({
    link: { module: "tasks", itemId: task.id },
    title: task.title,
    private: task.private,
  });
  const items: MenuItem[] = [
    ...(mayShare(viewer, task)
      ? [
          {
            label: t("task.share"),
            icon: <Icon name="share-2" size={14} />,
            disabled: actions.sharing,
            onSelect: actions.share,
          },
        ]
      : []),
    ...(canUndo
      ? [
          {
            label: t("task.undoDone"),
            icon: <Icon name="undo-2" size={14} />,
            disabled: actions.marking,
            onSelect: actions.undoDone,
          },
        ]
      : []),
    ...itemActions.menuItems,
    ...(mayDelete(viewer, task)
      ? [
          ...(canUndo || mayShare(viewer, task) || itemActions.menuItems.length > 0
            ? [{ divider: true }]
            : []),
          {
            label: t("task.delete"),
            icon: <Icon name="trash-2" size={14} />,
            danger: true,
            onSelect: onDelete,
          },
        ]
      : []),
  ];
  // The open dialog stays though the menu goes, as chat switched off meanwhile empties it.
  return (
    <>
      {items.length === 0 ? null : (
        <Menu
          align="end"
          width={232}
          items={items}
          trigger={
            <IconButton
              variant="ghost"
              label={t("task.more")}
              icon={<Icon name="more-horizontal" size={16} />}
            />
          }
        />
      )}
      {itemActions.dialog}
    </>
  );
}

/** Whoever marked a waiting task done undoes it from its Approval card. */
function approvalOffersUndo(viewer: TaskViewer, task: Task): boolean {
  return (
    task.status === "waiting-for-approval" &&
    task.doneBy === viewer.memberId &&
    mayUndoDone(viewer, task)
  );
}

/**
 * A task waiting for approval, in the info tone: who marked it done and when, and, while Rewards
 * is on, the points approving adds. A Parent approves it or sends it back; whoever marked it done
 * may undo it.
 */
function ApprovalCard({
  task,
  viewer,
  actions,
  onSendBack,
}: {
  readonly task: Task;
  readonly viewer: TaskViewer;
  readonly actions: TaskActions;
  readonly onSendBack: () => void;
}) {
  const { t, i18n } = useTranslation("tasks");
  const headingId = useId();
  const nameOf = useMemberNameOf();
  const rewardsOn = useModuleOn(REWARDS_MODULE_KEY);
  const canApprove = mayApprove(viewer, task);
  const canUndo = approvalOffersUndo(viewer, task);
  const doneBy = task.doneBy === null ? undefined : nameOf(task.doneBy);
  const when = task.doneAt === null ? "" : sinceText(task.doneAt, i18n.language);
  const hint =
    doneBy === undefined
      ? undefined
      : rewardsOn && task.points > 0
        ? t("task.approveHint", { name: doneBy, when, points: task.points })
        : t("task.doneHint", { name: doneBy, when });

  return (
    <Card className="border-info-border bg-info-subtle" bodyClassName="p-4 md:px-5">
      <section aria-labelledby={headingId} className="flex flex-col gap-4">
        <div className="flex items-center gap-3.5">
          <span
            aria-hidden="true"
            className="grid size-10 flex-none place-items-center rounded-md bg-card text-info-foreground shadow-xs"
          >
            <Icon name="hourglass" size={20} />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id={headingId} className="m-0 type-card-title text-foreground">
              {t(canApprove ? "task.waitingForYou" : "task.waitingForParent")}
            </h2>
            <p className="m-0 type-body-sm text-muted-foreground">{hint}</p>
          </div>
        </div>
        {canApprove || canUndo ? (
          // Under 768px the buttons share the card's width; from 768px they line up under the
          // words, past the 40px icon and its 14px gap.
          <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:pl-13.5">
            {canApprove ? (
              <>
                <Button
                  variant="secondary"
                  iconLeft={<Icon name="reply" size={14} />}
                  onClick={onSendBack}
                >
                  {t("task.sendBack")}
                </Button>
                <Button
                  iconLeft={<Icon name="check" size={14} />}
                  loading={actions.approving}
                  onClick={actions.approve}
                >
                  {t("task.approve")}
                </Button>
              </>
            ) : (
              <Button
                variant="secondary"
                iconLeft={<Icon name="undo-2" size={14} />}
                loading={actions.marking}
                onClick={actions.undoDone}
                className="col-span-2 md:col-span-1"
              >
                {t("task.undo")}
              </Button>
            )}
          </div>
        ) : null}
      </section>
    </Card>
  );
}

/** Why a Parent sent the task back, in the Approval card's place while it is open again. */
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

/**
 * Asks a Parent why the task goes back, 1–200 characters, then sends it back and says so. A form
 * opens as one does (spec.md › Forms): a dialog from 768px, a sheet below. Rendered only while
 * open, so it starts empty.
 */
function SendBackDialog({ task, onClose }: { readonly task: Task; readonly onClose: () => void }) {
  const { t } = useTranslation("tasks");
  const toast = useToast();
  const rewardsOn = useModuleOn(REWARDS_MODULE_KEY);
  const sendBack = useSendBackTask(task.id);
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const missing = reason.trim() === "";

  function submit() {
    setChecked(true);
    if (missing) return;
    sendBack.mutate(reason.trim(), {
      onSuccess: () => {
        onClose();
        toast.show({ tone: "success", title: t("toast.sentBack", { title: task.title }) });
      },
    });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("task.sendBackTitle")}
      // While Rewards is off, no points show on the task's page.
      description={t(
        rewardsOn && task.points > 0 ? "task.sendBackBody" : "task.sendBackBodyNoPoints",
        { title: task.title },
      )}
      primary={{ label: t("task.sendBackConfirm"), loading: sendBack.isPending }}
      cancelLabel={t("task.cancel")}
      closeLabel={t("task.close")}
      error={
        sendBack.isError ? <Alert tone="danger">{actionErrorText(sendBack.error, t)}</Alert> : null
      }
      onSubmit={submit}
    >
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
    </FormDialog>
  );
}

/**
 * Delete's confirmation, which asks of a recurring task whether to delete this copy alone or the
 * whole series, then goes back to the tasks.
 */
function DeleteDialog({
  task,
  open,
  onClose,
}: {
  readonly task: Task;
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("tasks");
  const navigate = useNavigate();
  const deleteTask = useDeleteTask(task.id);
  const recurring = task.seriesId !== null;
  const close = () => {
    deleteTask.reset();
    onClose();
  };
  const remove = (scope: DeleteScope) => {
    deleteTask.mutate(scope, {
      onSuccess: () => {
        void navigate({ to: tasksPath });
      },
    });
  };

  return (
    <Dialog
      open={open}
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
  );
}

/** A line under the details: who made the task, marked it done or approved it. */
function FactLine({ children }: { readonly children: ReactNode }) {
  return <p className="m-0 type-body-sm text-subtle-foreground">{children}</p>;
}

/**
 * Details: its description; whom it is for, when it is due (overdue in red), how it repeats, its
 * points while the member may use Rewards, its category and priority; then who made it, and who
 * marked it done and approved it.
 */
function TaskFacts({ task, className }: { readonly task: Task; readonly className: string }) {
  const { t, i18n } = useTranslation("tasks");
  const rewardsOn = useModuleOn(REWARDS_MODULE_KEY);
  const today = useFamilyToday();
  const nameOf = useMemberNameOf();
  const due = rowDue(task, today, t, i18n.language);
  // A connection that made the task, such as Home Assistant, is its owner and no member.
  const madeByApp = task.addedThrough?.id === task.ownerId ? task.addedThrough.name : undefined;
  // "Added by Anna through Claude" takes the place of "Made by Anna"; an app's own "Made by" stays,
  // so its "Added by" is left out.
  const madeBy = madeByApp ?? (task.addedThrough ? undefined : nameOf(task.ownerId));
  const doneBy = task.status === "done" && task.doneBy !== null ? nameOf(task.doneBy) : undefined;
  const approvedBy =
    task.status === "done" && task.approvedBy !== null ? nameOf(task.approvedBy) : undefined;
  const madeOn = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(
    new Date(task.createdAt),
  );

  return (
    <Section title={t("task.details")} className={cn("min-w-0", className)}>
      <Card>
        <div className="flex flex-col gap-3">
          {task.description === "" ? null : (
            <p className="m-0 border-b border-solid border-border pb-3 type-body whitespace-pre-wrap text-foreground wrap-anywhere">
              {task.description}
            </p>
          )}
          <DescriptionList
            labelWidth={96}
            items={[
              { label: t("task.givenTo"), value: <Assignee assigneeId={task.assigneeId} /> },
              {
                label: t("task.dueLabel"),
                value:
                  due === undefined ? (
                    t("row.noDate")
                  ) : (
                    <span className={due.overdue ? "text-destructive-text" : undefined}>
                      {due.text}
                    </span>
                  ),
              },
              ...(task.repeat === null
                ? []
                : [{ label: t("task.repeatLabel"), value: <RepeatMark repeat={task.repeat} /> }]),
              ...(rewardsOn && task.points > 0
                ? [
                    {
                      label: t("task.pointsLabel"),
                      value: <PointsMark points={task.points} compact />,
                    },
                  ]
                : []),
              { label: t("task.category"), value: t(`categories.${task.category}`) },
              { label: t("task.priority"), value: t(`priorities.${task.priority}`) },
            ]}
          />
          {madeBy === undefined ? null : (
            <FactLine>{t("task.madeBy", { name: madeBy, date: madeOn })}</FactLine>
          )}
          <MadeThroughLines
            item={madeByApp === undefined ? task : { changedThrough: task.changedThrough }}
            addedAt={task.createdAt}
          />
          {doneBy === undefined ? null : <FactLine>{t("task.doneBy", { name: doneBy })}</FactLine>}
          {approvedBy === undefined ? null : (
            <FactLine>{t("task.approvedBy", { name: approvedBy })}</FactLine>
          )}
        </div>
      </Card>
    </Section>
  );
}

/** The steps to tick, by whoever may: the task's assignee, or a member with edit. */
function Checklist({ task, viewer }: { readonly task: Task; readonly viewer: TaskViewer }) {
  const { t } = useTranslation("tasks");
  const tick = useTickChecklistStep(task.id);
  const canTick = mayTickSteps(viewer, task);
  const ticked = task.checklist.filter((step) => step.ticked).length;
  const progress = checklistProgress(task, t);

  return (
    <Section
      title={t("task.checklist")}
      actions={
        <span className="flex items-center gap-2.5 type-body-sm text-subtle-foreground">
          {progress}
          <ProgressBar
            size="sm"
            value={ticked}
            max={task.checklist.length}
            tone={ticked === task.checklist.length ? "success" : "accent"}
            label={t("task.checklist")}
            {...(progress === undefined ? {} : { valueText: progress })}
            className="w-16"
          />
        </span>
      }
    >
      <Card padding="none">
        <ul aria-label={t("task.checklist")} className="m-0 flex list-none flex-col p-0">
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
    </Section>
  );
}
