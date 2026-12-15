import { REWARDS_MODULE_KEY, type Task } from "@nothomealone/contracts";
import { Button, useToast, type ToastOptions } from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  taskQuery,
  useApproveTask,
  useMarkTaskDone,
  useShareTask,
  type DoneOutcome,
} from "../../api/tasks.ts";
import { useModuleOn } from "../../shell/use-module-on.ts";
import { actionErrorText, dueText, useMemberNameOf } from "./task-parts.tsx";
import { mayUndoDone, type TaskViewer } from "./task-rules.ts";

/** What the task's page may do with it, and how those calls stand. */
export interface TaskActions {
  readonly markDone: () => void;
  readonly undoDone: () => void;
  readonly approve: () => void;
  readonly share: () => void;
  /** True while marking done or undoing it. */
  readonly marking: boolean;
  readonly approving: boolean;
  readonly sharing: boolean;
  /** Why the last of them failed, shown on the page; undefined while none did. */
  readonly error: unknown;
}

/** A failure the page shows from the mutation's own error, so its promise needs nothing more. */
function ignore(): undefined {
  return undefined;
}

/**
 * The task page's own actions, each toasting what it did in the past tense (spec.md › Feedback):
 * "Feed the cat done.", or that it waits for a Parent, with the due date of a repeating task's next
 * copy; "Feed the cat approved. 10 points added to Ben." while Rewards is on. Both offer Undo while
 * the member may undo (task-rules.ts), which opens the task again and, for an approval, takes the
 * points back, as Undo done does. An undo that kept the next copy, as someone had changed it, says
 * it stays on the list.
 */
export function useTaskActions(task: Task, viewer: TaskViewer): TaskActions {
  const { t, i18n } = useTranslation("tasks");
  const toast = useToast();
  const queryClient = useQueryClient();
  const rewardsOn = useModuleOn(REWARDS_MODULE_KEY);
  const nameOf = useMemberNameOf();
  const markDone = useMarkTaskDone(task.id);
  // The toast's Undo, apart from the page's: the page may be gone by then, so it fails in a toast.
  const undoFromToast = useMarkTaskDone(task.id);
  const approve = useApproveTask(task.id);
  const share = useShareTask(task.id);
  const title = task.title;

  function announceUndone(outcome: DoneOutcome) {
    if (outcome.done || outcome.nextTask !== "kept") return;
    toast.show({
      tone: "info",
      title: t("task.nextCopyKept"),
      description: t("task.nextCopyKeptBody"),
    });
  }

  function showUndoError(error: unknown) {
    toast.show({ tone: "danger", title: actionErrorText(error, t) });
  }

  /** Shows the toast, with Undo when the member may open the task again. */
  function showWithUndo(options: Omit<ToastOptions, "action">, offersUndo: boolean) {
    const id = toast.show({
      ...options,
      ...(offersUndo
        ? {
            action: (
              <Button
                variant="secondary"
                onClick={() => {
                  toast.dismiss(id);
                  void undoFromToast.mutateAsync(false).then(announceUndone, showUndoError);
                }}
              >
                {t("toast.undo")}
              </Button>
            ),
          }
        : {}),
    });
  }

  /** "The next one is on the list.", with its due date once it loads. */
  async function nextCopyText(nextTaskId: string): Promise<string> {
    // The copy is made all the same; without it loaded, the words go without its due date.
    const next = await queryClient.query(taskQuery(nextTaskId)).catch(() => undefined);
    const due = next === undefined ? undefined : dueText(next, t, i18n.language);
    return due === undefined ? t("task.nextCopyMade") : t("task.nextCopyMadeDue", { due });
  }

  async function announceDone(outcome: DoneOutcome) {
    if (!outcome.done) return;
    const waiting = outcome.task.status === "waiting-for-approval";
    const description =
      outcome.nextTaskId === null ? undefined : await nextCopyText(outcome.nextTaskId);
    showWithUndo(
      {
        tone: "success",
        title: t(waiting ? "toast.doneWaiting" : "toast.done", { title }),
        description,
      },
      mayUndoDone(viewer, outcome.task),
    );
  }

  function announceApproved(approved: Task) {
    const earner = approved.pointsMemberId === null ? undefined : nameOf(approved.pointsMemberId);
    // While Rewards is off, no points show on the task's page, its toasts included.
    const withPoints = rewardsOn && approved.pointsAdded > 0 && earner !== undefined;
    showWithUndo(
      {
        tone: "success",
        title: withPoints
          ? t("toast.approved", { title, points: approved.pointsAdded, name: earner })
          : t("toast.approvedNoPoints", { title }),
      },
      mayUndoDone(viewer, approved),
    );
  }

  return {
    markDone: () => {
      // mutateAsync, not mutate's callbacks: an unmounted mutate calls nothing, and the toast
      // still has to say it was done.
      void markDone.mutateAsync(true).then(announceDone, ignore);
    },
    undoDone: () => {
      void markDone.mutateAsync(false).then(announceUndone, ignore);
    },
    approve: () => {
      void approve.mutateAsync().then(announceApproved, ignore);
    },
    share: () => {
      share.mutate();
    },
    marking: markDone.isPending,
    approving: approve.isPending,
    sharing: share.isPending,
    error: [markDone, approve, share].find((action) => action.isError)?.error ?? undefined,
  };
}
