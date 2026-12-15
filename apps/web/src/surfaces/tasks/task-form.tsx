import {
  CHECKLIST_MAX_STEPS,
  CHECKLIST_STEP_MAX_LENGTH,
  problemTypes,
  REWARDS_MODULE_KEY,
  TASK_DESCRIPTION_MAX_LENGTH,
  TASK_POINTS_MAX,
  TASK_TITLE_MAX_LENGTH,
  taskCategories,
  taskPriorities,
  type ChangeTask,
  type CreateTask,
  type Task,
  type TaskCategory,
  type TaskPriority,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Icon,
  IconButton,
  Input,
  Select,
  Switch,
  Textarea,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useChangeTask, useCreateTask, useTaskAssignees } from "../../api/tasks.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import {
  noRepeat,
  repeatDraftOf,
  repeatOf,
  sameRepeat,
  type RepeatDraft,
} from "../../shell/repeat/repeat-draft.ts";
import { RepeatFields } from "../../shell/repeat/repeat-fields.tsx";
import { useModuleOn } from "../../shell/use-module-on.ts";
import { useMemberNameOf } from "./task-parts.tsx";
import { maySetPoints } from "./task-rules.ts";
import { useTaskViewer } from "./use-task-viewer.ts";

/** A step as the form holds it: `id` for a step the task has, so it keeps its tick. */
interface StepDraft {
  /** The row's own key, as a new step has no id yet. */
  readonly key: number;
  readonly id?: string;
  readonly text: string;
}

interface Draft {
  readonly title: string;
  readonly description: string;
  readonly category: TaskCategory;
  readonly priority: TaskPriority;
  /** The member's id, or "" for anyone. */
  readonly assigneeId: string;
  /** `YYYY-MM-DD`, or "" for none. */
  readonly dueDate: string;
  /** `HH:MM`, or "" for none. */
  readonly dueTime: string;
  readonly private: boolean;
  readonly steps: readonly StepDraft[];
  readonly repeat: RepeatDraft;
  /** As typed: a whole number 0–100 once valid. */
  readonly points: string;
}

function draftOf(task: Task | undefined): Draft {
  return {
    title: task?.title ?? "",
    description: task?.description ?? "",
    category: task?.category ?? "other",
    priority: task?.priority ?? "medium",
    assigneeId: task?.assigneeId ?? "",
    dueDate: task?.dueDate ?? "",
    dueTime: task?.dueTime ?? "",
    private: task?.private ?? false,
    steps: (task?.checklist ?? []).map((step, index) => ({
      key: index,
      id: step.id,
      text: step.text,
    })),
    repeat: repeatDraftOf(task?.repeat ?? null),
    points: String(task?.points ?? 0),
  };
}

/** The draft's points, or undefined while they aren't a whole number 0–100. */
function pointsOf(draft: Draft): number | undefined {
  if (!/^\d{1,3}$/.test(draft.points.trim())) return undefined;
  const points = Number(draft.points.trim());
  return points <= TASK_POINTS_MAX ? points : undefined;
}

/** The steps as they are sent: trimmed, and an emptied one left out. */
function stepsOf(draft: Draft) {
  return draft.steps
    .map((step) => ({ ...step, text: step.text.trim() }))
    .filter((step) => step.text !== "");
}

/**
 * The new task, every field given, so the server's defaults never surprise the member; its points
 * only when the member may set them (`withPoints`), as the server refuses them otherwise.
 */
function newTaskOf(draft: Draft, withPoints: boolean): CreateTask {
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    category: draft.category,
    priority: draft.priority,
    // A private task stays given to its owner, so it says nothing of whom it is for.
    ...(draft.private ? { private: true } : { assigneeId: draft.assigneeId || null }),
    dueDate: draft.dueDate || null,
    dueTime: draft.dueDate === "" ? null : draft.dueTime || null,
    checklist: stepsOf(draft).map((step) => ({ text: step.text })),
    repeat: draft.dueDate === "" ? null : repeatOf(draft.repeat),
    ...(withPoints ? { points: pointsOf(draft) ?? 0 } : {}),
  };
}

/** What the member changed, alone: a field left as it was isn't sent. */
function changeOf(task: Task, draft: Draft, withPoints: boolean): ChangeTask {
  const next = newTaskOf(draft, withPoints);
  const steps = stepsOf(draft);
  const stepsChanged =
    steps.length !== task.checklist.length ||
    steps.some((step, index) => {
      const before = task.checklist[index];
      return step.id !== before?.id || step.text !== before?.text;
    });
  return {
    ...(next.title === task.title ? {} : { title: next.title }),
    ...(next.description === task.description ? {} : { description: next.description }),
    ...(next.category === task.category ? {} : { category: next.category }),
    ...(next.priority === task.priority ? {} : { priority: next.priority }),
    // A private task is never given, so its assignee is never sent.
    ...(task.private || next.assigneeId === task.assigneeId
      ? {}
      : { assigneeId: next.assigneeId ?? null }),
    ...(next.dueDate === task.dueDate ? {} : { dueDate: next.dueDate ?? null }),
    ...(next.dueTime === task.dueTime ? {} : { dueTime: next.dueTime ?? null }),
    ...(sameRepeat(next.repeat ?? null, task.repeat) ? {} : { repeat: next.repeat ?? null }),
    ...(next.points === undefined || next.points === task.points ? {} : { points: next.points }),
    // The whole checklist replaces the task's; a kept step's id keeps its tick.
    ...(stepsChanged
      ? {
          checklist: steps.map((step) =>
            step.id === undefined ? { text: step.text } : { id: step.id, text: step.text },
          ),
        }
      : {}),
  };
}

export interface TaskFormProps {
  /** The task to edit; a new task without it. */
  readonly task?: Task;
  /** Called with the task as the server answered it. */
  readonly onSaved: (task: Task) => void;
  readonly onCancel: () => void;
}

/**
 * Makes a task, or edits one: its texts, category, priority, whom it is for, when, how it repeats
 * and its steps.
 */
export function TaskForm({ task, onSaved, onCancel }: TaskFormProps) {
  const { t } = useTranslation("tasks");
  const checklistId = useId();
  const assignees = useTaskAssignees();
  const nameOf = useMemberNameOf();
  const createTask = useCreateTask();
  const changeTask = useChangeTask(task?.id ?? "");
  const save = task === undefined ? createTask : changeTask;
  const [draft, setDraft] = useState<Draft>(() => draftOf(task));
  const nextKey = useRef(draft.steps.length);
  const [focusedStep, setFocusedStep] = useState<number | undefined>(undefined);
  const [pointsChecked, setPointsChecked] = useState(false);
  const viewer = useTaskViewer();
  const rewardsOn = useModuleOn(REWARDS_MODULE_KEY);
  // A Parent sets points while the family uses Rewards, never on a private task, nor on a done
  // one, whose points are locked.
  const showsPoints =
    rewardsOn &&
    viewer !== undefined &&
    maySetPoints(viewer, {
      private: draft.private,
      ...(task === undefined ? {} : { status: task.status }),
    });
  const pointsInvalid = showsPoints && pointsOf(draft) === undefined;

  function change(fields: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...fields }));
  }

  function changeStep(key: number, text: string) {
    change({ steps: draft.steps.map((step) => (step.key === key ? { ...step, text } : step)) });
  }

  function addStep() {
    const key = nextKey.current;
    nextKey.current += 1;
    change({ steps: [...draft.steps, { key, text: "" }] });
    setFocusedStep(key);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.title.trim() === "") return;
    setPointsChecked(true);
    if (pointsInvalid) return;
    if (task === undefined) {
      createTask.mutate(newTaskOf(draft, showsPoints), { onSuccess: onSaved });
      return;
    }
    const changed = changeOf(task, draft, showsPoints);
    if (Object.keys(changed).length === 0) {
      onSaved(task);
      return;
    }
    changeTask.mutate(changed, { onSuccess: onSaved });
  }

  const assigneeRefused = problemTypeOf(save.error) === problemTypes.assigneeNotAllowed;
  // A private task stays given to its owner, so it has no one to choose.
  const showsAssignee = !draft.private;
  // The member it is given to now stays a choice even if they may no longer be given tasks, so
  // the select never shows someone else; the server then says why when it is saved.
  const assigneeOptions = [
    { value: "", label: t("task.anyone") },
    ...(assignees.data?.assignees ?? []).map((assignee) => ({
      value: assignee.memberId,
      label: assignee.displayName,
    })),
  ];
  if (
    draft.assigneeId !== "" &&
    !assigneeOptions.some((option) => option.value === draft.assigneeId)
  ) {
    assigneeOptions.push({
      value: draft.assigneeId,
      label: nameOf(draft.assigneeId) ?? t("task.unknownMember"),
    });
  }

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-col gap-5">
      <Input
        label={t("form.title")}
        autoComplete="off"
        // The member just asked to make or edit the task, so the title takes the focus.
        autoFocus
        maxLength={TASK_TITLE_MAX_LENGTH}
        required
        value={draft.title}
        onChange={(event) => {
          change({ title: event.target.value });
        }}
      />
      <Textarea
        label={t("form.description")}
        rows={3}
        maxLength={TASK_DESCRIPTION_MAX_LENGTH}
        value={draft.description}
        onChange={(event) => {
          change({ description: event.target.value });
        }}
      />
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          label={t("form.category")}
          value={draft.category}
          options={taskCategories.map((category) => ({
            value: category,
            label: t(`categories.${category}`),
          }))}
          onChange={(value) => {
            const category = taskCategories.find((candidate) => candidate === value);
            if (category !== undefined) change({ category });
          }}
        />
        <Select
          label={t("form.priority")}
          value={draft.priority}
          options={taskPriorities.map((priority) => ({
            value: priority,
            label: t(`priorities.${priority}`),
          }))}
          onChange={(value) => {
            const priority = taskPriorities.find((candidate) => candidate === value);
            if (priority !== undefined) change({ priority });
          }}
        />
        <Input
          type="date"
          label={t("form.dueDate")}
          value={draft.dueDate}
          onChange={(event) => {
            const dueDate = event.target.value;
            // No day, no time and no repeat: the server refuses either without one.
            change(dueDate === "" ? { dueDate, dueTime: "", repeat: noRepeat } : { dueDate });
          }}
        />
        <Input
          type="time"
          label={t("form.dueTime")}
          hint={draft.dueDate === "" ? t("form.dueTimeNeedsDate") : undefined}
          disabled={draft.dueDate === ""}
          value={draft.dueTime}
          onChange={(event) => {
            change({ dueTime: event.target.value });
          }}
        />
      </div>
      <RepeatFields
        repeat={draft.repeat}
        firstDate={draft.dueDate}
        needsDateHint={t("form.repeatNeedsDate")}
        onChange={(repeat) => {
          change({ repeat });
        }}
      />
      {task === undefined ? (
        <Switch
          label={t("form.private")}
          description={t("form.privateHint")}
          checked={draft.private}
          onChange={(checked) => {
            change({ private: checked });
          }}
        />
      ) : null}
      {showsAssignee ? (
        <Select
          label={t("form.assignee")}
          value={draft.assigneeId}
          options={assigneeOptions}
          {...(assigneeRefused ? { error: t("form.assigneeNotAllowed") } : {})}
          onChange={(assigneeId) => {
            change({ assigneeId });
          }}
        />
      ) : null}
      {showsPoints ? (
        <Input
          type="number"
          inputMode="numeric"
          label={t("form.points")}
          hint={t("form.pointsHint")}
          // No min or max: the form's own check says what is wrong, rather than the browser's.
          className="sm:max-w-48"
          value={draft.points}
          {...(pointsChecked && pointsInvalid ? { error: t("form.pointsInvalid") } : {})}
          onChange={(event) => {
            change({ points: event.target.value });
          }}
        />
      ) : null}
      <section aria-labelledby={checklistId} className="flex min-w-0 flex-col gap-3">
        <h2 id={checklistId} className="m-0 type-section-title text-foreground">
          {t("form.checklist")}
        </h2>
        {draft.steps.length > 0 ? (
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {draft.steps.map((step, index) => (
              <li key={step.key} className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Input
                    label={t("form.step", { number: index + 1 })}
                    autoComplete="off"
                    // A step just added takes the focus, so the member types it straight away.
                    autoFocus={step.key === focusedStep}
                    maxLength={CHECKLIST_STEP_MAX_LENGTH}
                    value={step.text}
                    onChange={(event) => {
                      changeStep(step.key, event.target.value);
                    }}
                  />
                </div>
                <IconButton
                  label={t("form.removeStep", { number: index + 1 })}
                  icon={<Icon name="trash-2" />}
                  onClick={() => {
                    change({ steps: draft.steps.filter((other) => other.key !== step.key) });
                  }}
                  className="flex-none"
                />
              </li>
            ))}
          </ol>
        ) : null}
        <div>
          <Button
            variant="secondary"
            iconLeft={<Icon name="plus" size={14} />}
            disabled={draft.steps.length >= CHECKLIST_MAX_STEPS}
            onClick={addStep}
          >
            {t("form.addStep")}
          </Button>
        </div>
      </section>
      {save.isError && !(assigneeRefused && showsAssignee) ? (
        <Alert tone="danger">{saveErrorText(save.error, assigneeRefused, t)}</Alert>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={save.isPending}>
          {t(task === undefined ? "form.create" : "form.save")}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          {t("form.cancel")}
        </Button>
      </div>
    </form>
  );
}

/** Why the task wasn't saved: the member it can't go to, a reason the common words name, or none. */
function saveErrorText(error: unknown, assigneeRefused: boolean, t: TFunction<"tasks">): string {
  if (assigneeRefused) return t("form.assigneeNotAllowed");
  const type = problemTypeOf(error);
  if (type === problemTypes.taskStateChanged) return t("form.pointsLocked");
  if (type === problemTypes.forbidden) return t("task.forbidden");
  const key = commonErrorKey(error);
  return key === "errors.generic" ? t("form.saveFailed") : t(key, { ns: "common" });
}
