import {
  AssigneeNotAllowed,
  ChecklistStepNotFound,
  DueTimeNeedsDate,
  InvalidTaskText,
  PrivateTaskPoints,
  TaskStateChanged,
} from "./errors.ts";
import type { Repeat, Series } from "./series.ts";
import {
  checkStepCount,
  normalizeDescription,
  normalizeStepText,
  normalizeTitle,
} from "./texts.ts";

/** A fixed list (docs/tasks/decisions/0009-tasks-core-as-built.md), `other` by default. */
export const taskCategories = [
  "homework",
  "cleaning",
  "cooking",
  "outdoor",
  "pet-care",
  "self-care",
  "shopping",
  "other",
] as const;
export type TaskCategory = (typeof taskCategories)[number];

export const taskPriorities = ["low", "medium", "high"] as const;
export type TaskPriority = (typeof taskPriorities)[number];

/**
 * Open, marked done by a Child and waiting for a Parent's approval, or done
 * (docs/tasks/decisions/0011-approval-and-points-as-built.md).
 */
export type TaskStatus = "open" | "waiting-for-approval" | "done";

/** A member's role, as approval asks of the member who marks a task done and who gets its points. */
export type MemberRole = "parent" | "child";

/** The member who marks a task done, with their role, which decides whether it waits. */
export interface Marker {
  readonly memberId: string;
  readonly role: MemberRole;
}

/** A step of a task's checklist: a text and a tick, nothing of its own besides (tasks 0001). */
export interface ChecklistStep {
  readonly id: string;
  readonly text: string;
  readonly ticked: boolean;
}

/** Who marked a task done, and when: both or neither, so one type holds the two. */
export interface Completion {
  readonly by: string;
  readonly at: Date;
}

/** The Parent who approved a task, and when; for a Parent marking a Child's task done, that Parent. */
export interface Approval {
  readonly by: string;
  readonly at: Date;
}

/** The Parent who last sent a task back, when and why; kept until it is marked done again. */
export interface SentBack {
  readonly by: string;
  readonly at: Date;
  readonly reason: string;
}

/** Who made a task: a member, or a connection such as Home Assistant, which is no member. */
export type TaskOwner =
  | { readonly ownerId: string; readonly ownerConnectionId?: null }
  | { readonly ownerId: null; readonly ownerConnectionId: string };

/** A task of the family (docs/tasks/spec.md, A task); comments come later. */
export interface Task {
  readonly id: string;
  readonly familyId: string;
  /** The member who made the task; null for one a connection made. */
  readonly ownerId: string | null;
  /** The connection that made the task, always a shared one; null for a member's. */
  readonly ownerConnectionId: string | null;
  readonly title: string;
  /** Empty for none. */
  readonly description: string;
  readonly category: TaskCategory;
  readonly priority: TaskPriority;
  /** The member it is given to, or null for "anyone"; a private task is given to its owner. */
  readonly assigneeId: string | null;
  /** Only its owner sees a private task (docs/tasks/decisions/0007-private-tasks.md). */
  readonly private: boolean;
  /** `YYYY-MM-DD` on the family's wall clock, or null for none. */
  readonly dueDate: string | null;
  /** `HH:MM` on the family's wall clock, or null for none; only with a due date. */
  readonly dueTime: string | null;
  /** 0 to 100, set by a Parent alone; a private task's are always 0. */
  readonly points: number;
  readonly status: TaskStatus;
  /** Null while the task is open; set while it waits for approval. */
  readonly done: Completion | null;
  /** Who gets its points once marked done: its assignee, or who marked an "anyone" task done; null while open. */
  readonly pointsMemberId: string | null;
  /** Null unless a Parent approved it, or marked a Child's task with points done. */
  readonly approval: Approval | null;
  /** The last time a Parent sent it back, or null; cleared once it is marked done again. */
  readonly sentBack: SentBack | null;
  /** In order. */
  readonly checklist: readonly ChecklistStep[];
  readonly createdAt: Date;
  /** When anything of the task last changed, its checklist's ticks included. */
  readonly updatedAt: Date;
  /** The series a recurring task is a copy of, or null for a task that doesn't repeat. */
  readonly seriesId: string | null;
  /** How its series repeats, read with the task; null with no series. */
  readonly repeat: Repeat | null;
  /** The next copy marking this copy done made, which undoing done may take back; null for none. */
  readonly nextCopyId: string | null;
}

/** A task after a change, and whether that changed it, so an unchanged one sends no event. */
export interface TaskChange {
  readonly task: Task;
  readonly changed: boolean;
}

/** What a new task holds besides its ids; a field left out takes its default. */
export interface NewTaskDetails {
  readonly title: string;
  readonly description?: string | undefined;
  readonly category?: TaskCategory | undefined;
  readonly priority?: TaskPriority | undefined;
  /** Left out: "anyone" for a shared task, the owner for a private one. */
  readonly assigneeId?: string | null | undefined;
  readonly private?: boolean | undefined;
  readonly dueDate?: string | null | undefined;
  readonly dueTime?: string | null | undefined;
  readonly checklist?: readonly { readonly text: string }[] | undefined;
  /** 0 when left out; whether the member may set them is the application's to check. */
  readonly points?: number | undefined;
}

/** What an edit changes; a field left out stays. Giving is {@link give}, apart. */
export interface TaskEdit {
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly category?: TaskCategory | undefined;
  readonly priority?: TaskPriority | undefined;
  /** Null clears the due date, and the due time with it. */
  readonly dueDate?: string | null | undefined;
  readonly dueTime?: string | null | undefined;
  /** The whole checklist as it is to be: a kept step by its id keeps its tick; a new one has none. */
  readonly checklist?:
    readonly { readonly id?: string | undefined; readonly text: string }[] | undefined;
  /** Changes only while the task is open or waiting (the points lock). */
  readonly points?: number | undefined;
}

/**
 * A new, open task of its owner, its texts checked against the text rules. A private task is
 * given to its owner: any other assignee, "anyone" included, is refused with `AssigneeNotAllowed`,
 * and so is a connection's private task, as nobody would see it. A due time without a due date is
 * refused with `DueTimeNeedsDate`, and points on a private task with `PrivateTaskPoints`. Whether a
 * member may be given a shared task, or set its points, is the application's to check, as it needs
 * their permission and role.
 */
export function newTask(
  ids: {
    readonly id: string;
    readonly familyId: string;
    /** Makes each new checklist step's id. */
    readonly stepId: () => string;
  } & TaskOwner,
  details: NewTaskDetails,
  at: Date,
): Task {
  const isPrivate = details.private ?? false;
  const givenToAnother = details.assigneeId !== undefined && details.assigneeId !== ids.ownerId;
  if (isPrivate && (ids.ownerId === null || givenToAnother)) throw new AssigneeNotAllowed();
  const points = details.points ?? 0;
  if (isPrivate && points !== 0) throw new PrivateTaskPoints();
  const dueDate = details.dueDate ?? null;
  const dueTime = details.dueTime ?? null;
  checkDue(dueDate, dueTime);
  const steps = details.checklist ?? [];
  checkStepCount(steps.length);
  return {
    id: ids.id,
    familyId: ids.familyId,
    ownerId: ids.ownerId,
    ownerConnectionId: ids.ownerConnectionId ?? null,
    title: normalizeTitle(details.title),
    description: normalizeDescription(details.description ?? ""),
    category: details.category ?? "other",
    priority: details.priority ?? "medium",
    assigneeId: isPrivate ? ids.ownerId : (details.assigneeId ?? null),
    private: isPrivate,
    dueDate,
    dueTime,
    points,
    status: "open",
    done: null,
    pointsMemberId: null,
    approval: null,
    sentBack: null,
    checklist: steps.map((step) => ({
      id: ids.stepId(),
      text: normalizeStepText(step.text),
      ticked: false,
    })),
    createdAt: at,
    updatedAt: at,
    seriesId: null,
    repeat: null,
    nextCopyId: null,
  };
}

/** The task as a copy of the series, repeating by its rule. */
export function inSeries(task: Task, series: Series): Task {
  return { ...task, seriesId: series.id, repeat: series.repeat };
}

/** The task out of any series, so it doesn't repeat. */
export function outOfSeries(task: Task): Task {
  return { ...task, seriesId: null, repeat: null };
}

/**
 * Whether nobody has written to the copy since it was made: no edit, giving, sharing, tick or
 * marking done, each of which moves `updatedAt` (docs/tasks/decisions/0010-recurring-as-built.md).
 */
export function isUnchangedCopy(task: Task): boolean {
  return task.status === "open" && task.updatedAt.getTime() === task.createdAt.getTime();
}

/**
 * The next copy of a recurring task, due on `dueDate`: the same title, description, category,
 * priority, assignee, due time, points, privacy, owner and series, with its checklist's steps
 * unticked. A shared task's assignee who may no longer be given tasks leaves it to "anyone"; a
 * private task stays given to its owner.
 */
export function nextCopyOf(
  task: Task,
  copy: {
    readonly id: string;
    readonly dueDate: string;
    /** Makes each checklist step's id. */
    readonly stepId: () => string;
    /** Whether the task's assignee may still be given tasks. */
    readonly assigneeAllowed: boolean;
  },
  at: Date,
): Task {
  return {
    ...task,
    id: copy.id,
    assigneeId: task.private || copy.assigneeAllowed ? task.assigneeId : null,
    dueDate: copy.dueDate,
    status: "open",
    done: null,
    pointsMemberId: null,
    approval: null,
    sentBack: null,
    checklist: task.checklist.map((step) => ({
      id: copy.stepId(),
      text: step.text,
      ticked: false,
    })),
    createdAt: at,
    updatedAt: at,
    nextCopyId: null,
  };
}

/** The copy pointing at the next copy marking it done made, or at none. */
export function withNextCopy(task: Task, nextCopyId: string | null): Task {
  return { ...task, nextCopyId };
}

/**
 * The task with its fields changed. Clearing the due date clears the due time too, unless the
 * edit sets a time as well, which `DueTimeNeedsDate` refuses, as it does any edit leaving a time
 * without a date. A checklist step named by an id the task lacks is `ChecklistStepNotFound`.
 * Points change only while the task is open or waiting: other points on a done task are
 * `TaskStateChanged`, and any on a private task `PrivateTaskPoints`. An edit to the values the
 * task has already changes nothing.
 */
export function edit(task: Task, changes: TaskEdit, stepId: () => string, at: Date): TaskChange {
  const dueDate = changes.dueDate === undefined ? task.dueDate : changes.dueDate;
  const dueTime =
    changes.dueTime !== undefined
      ? changes.dueTime
      : changes.dueDate === null
        ? null
        : task.dueTime;
  checkDue(dueDate, dueTime);
  const points = changes.points ?? task.points;
  if (points !== task.points) {
    if (task.private) throw new PrivateTaskPoints();
    if (task.status === "done") throw new TaskStateChanged("A done task's points don't change.");
  }
  const edited: Task = {
    ...task,
    title: changes.title === undefined ? task.title : normalizeTitle(changes.title),
    description:
      changes.description === undefined
        ? task.description
        : normalizeDescription(changes.description),
    category: changes.category ?? task.category,
    priority: changes.priority ?? task.priority,
    dueDate,
    dueTime,
    points,
    checklist:
      changes.checklist === undefined
        ? task.checklist
        : replacedChecklist(task.checklist, changes.checklist, stepId),
  };
  if (sameFields(task, edited)) return { task, changed: false };
  return { task: { ...edited, updatedAt: at }, changed: true };
}

/**
 * Gives the task to a member, or to "anyone" with null. A private task stays given to its owner:
 * giving it to anyone else is `AssigneeNotAllowed`. Whether the member may be given it is the
 * application's to check.
 */
export function give(task: Task, assigneeId: string | null, at: Date): TaskChange {
  if (task.assigneeId === assigneeId) return { task, changed: false };
  if (task.private) throw new AssigneeNotAllowed();
  return { task: { ...task, assigneeId, updatedAt: at }, changed: true };
}

/** Shares a private task with everyone who sees tasks; a shared task stays shared (tasks 0007). */
export function share(task: Task, at: Date): TaskChange {
  if (!task.private) return { task, changed: false };
  return { task: { ...task, private: false, updatedAt: at }, changed: true };
}

/**
 * Who gets the task's points once `markerId` marks it done: the member it is given to, or for an
 * "anyone" task the member who marks it done (tasks 0011).
 */
export function pointsMemberOf(task: Task, markerId: string): string {
  return task.assigneeId ?? markerId;
}

/**
 * Whether marking the task done waits for a Parent's approval: Rewards is on, the task has points,
 * a Child marks it done, and the member who gets the points is not a Parent. A removed or unknown
 * points member, `undefined` here, counts as not a Parent, so a doubt waits rather than adds points
 * (tasks 0011). While Rewards is off nothing adds points, so nothing waits (docs/rewards/spec.md).
 */
export function needsApproval(
  task: Task,
  marker: Marker,
  pointsMemberRole: MemberRole | undefined,
  rewardsOn: boolean,
): boolean {
  return rewardsOn && task.points > 0 && marker.role === "child" && pointsMemberRole !== "parent";
}

/**
 * Marks an open task done by the marker, whatever its steps (tasks 0001): waiting for approval when
 * {@link needsApproval} says so, otherwise done at once. A Parent marking a Child's task with
 * points done counts as approving it, so they are recorded as its approver, while Rewards is on.
 * A done or waiting task keeps who marked it done first, so two members marking it at once both see
 * who did it first. `pointsMemberRole` is the role of {@link pointsMemberOf}'s member, undefined for
 * one removed.
 */
export function markDone(
  task: Task,
  marker: Marker,
  pointsMemberRole: MemberRole | undefined,
  rewardsOn: boolean,
  at: Date,
): TaskChange {
  if (task.status !== "open") return { task, changed: false };
  const waits = needsApproval(task, marker, pointsMemberRole, rewardsOn);
  const approvedNow =
    rewardsOn &&
    !waits &&
    task.points > 0 &&
    marker.role === "parent" &&
    pointsMemberRole !== "parent";
  return {
    task: {
      ...task,
      status: waits ? "waiting-for-approval" : "done",
      done: { by: marker.memberId, at },
      pointsMemberId: pointsMemberOf(task, marker.memberId),
      approval: approvedNow ? { by: marker.memberId, at } : null,
      sentBack: null,
      updatedAt: at,
    },
    changed: true,
  };
}

/**
 * The points a task just done, at once or by approval, adds to its points member: its points while
 * Rewards is on, none while it is off (docs/rewards/spec.md). Undoing it takes back what its points
 * history shows it added, not this, as Rewards may have been switched since.
 */
export function pointsToAdd(task: Task, rewardsOn: boolean): number {
  return rewardsOn && task.status === "done" ? task.points : 0;
}

/**
 * Approves a task waiting for approval by the Parent `by`: it is done, and its points are the
 * application's to add. Any other task is `TaskStateChanged`, as another Parent may have acted.
 */
export function approve(task: Task, by: string, at: Date): TaskChange {
  if (task.status !== "waiting-for-approval") {
    throw new TaskStateChanged("Only a task waiting for approval is approved.");
  }
  return {
    task: { ...task, status: "done", approval: { by, at }, sentBack: null, updatedAt: at },
    changed: true,
  };
}

/**
 * Sends a task waiting for approval back, open again with the Parent's reason, which it keeps
 * until it is marked done again. Who marked it done, who gets its points and the next copy it made
 * are cleared; the application takes that copy back or keeps it. Any other task is
 * `TaskStateChanged`. The reason comes trimmed and checked by the contract's schema.
 */
export function sendBack(task: Task, by: string, reason: string, at: Date): TaskChange {
  if (task.status !== "waiting-for-approval") {
    throw new TaskStateChanged("Only a task waiting for approval is sent back.");
  }
  return {
    task: {
      ...opened(task),
      sentBack: { by, at, reason: reason.trim() },
      updatedAt: at,
    },
    changed: true,
  };
}

/**
 * Opens a done or waiting task again, clearing who marked it done, who gets its points, its
 * approval and the next copy it made, which the application takes back or keeps; the points it
 * added, if any, are the application's to take back. An open task is `TaskStateChanged`.
 */
export function undoDone(task: Task, at: Date): TaskChange {
  if (task.status === "open") throw new TaskStateChanged("An open task isn't done.");
  return { task: { ...opened(task), updatedAt: at }, changed: true };
}

/** Ticks a step of the checklist; a ticked step stays as it is. */
export function tickStep(task: Task, stepId: string, at: Date): TaskChange {
  return withTick(task, stepId, true, at);
}

/** Unticks a step of the checklist; an unticked step stays as it is. */
export function untickStep(task: Task, stepId: string, at: Date): TaskChange {
  return withTick(task, stepId, false, at);
}

/**
 * The order the open views show tasks in: by due date, none last, then priority, high first, then
 * oldest made first. Ties fall back to the id, so the order is the same on every read.
 */
export function inOpenOrder(tasks: readonly Task[]): Task[] {
  return tasks.toSorted(
    (a, b) =>
      byDueDate(a, b) ||
      priorityRank(b.priority) - priorityRank(a.priority) ||
      a.createdAt.getTime() - b.createdAt.getTime() ||
      byId(a, b),
  );
}

/** How a priority ranks: higher is more urgent. */
export function priorityRank(priority: TaskPriority): number {
  return taskPriorities.indexOf(priority);
}

/** The task open, as if never marked done. */
function opened(task: Task): Task {
  return {
    ...task,
    status: "open",
    done: null,
    pointsMemberId: null,
    approval: null,
    nextCopyId: null,
  };
}

function checkDue(dueDate: string | null, dueTime: string | null): void {
  if (dueTime !== null && dueDate === null) throw new DueTimeNeedsDate();
}

function withTick(task: Task, stepId: string, ticked: boolean, at: Date): TaskChange {
  const step = task.checklist.find((each) => each.id === stepId);
  if (step === undefined) throw new ChecklistStepNotFound();
  if (step.ticked === ticked) return { task, changed: false };
  return {
    task: {
      ...task,
      checklist: task.checklist.map((each) => (each.id === stepId ? { ...each, ticked } : each)),
      updatedAt: at,
    },
    changed: true,
  };
}

function replacedChecklist(
  current: readonly ChecklistStep[],
  steps: readonly { readonly id?: string | undefined; readonly text: string }[],
  stepId: () => string,
): ChecklistStep[] {
  checkStepCount(steps.length);
  const keptIds = new Set<string>();
  return steps.map((step) => {
    const text = normalizeStepText(step.text);
    if (step.id === undefined) return { id: stepId(), text, ticked: false };
    const kept = current.find((each) => each.id === step.id);
    if (kept === undefined) throw new ChecklistStepNotFound();
    if (keptIds.has(kept.id)) throw new InvalidTaskText("A checklist step is named twice.");
    keptIds.add(kept.id);
    return { ...kept, text };
  });
}

function sameFields(a: Task, b: Task): boolean {
  return (
    a.title === b.title &&
    a.description === b.description &&
    a.category === b.category &&
    a.priority === b.priority &&
    a.dueDate === b.dueDate &&
    a.dueTime === b.dueTime &&
    a.points === b.points &&
    a.checklist.length === b.checklist.length &&
    a.checklist.every((step, index) => {
      const other = b.checklist[index];
      return (
        other !== undefined &&
        step.id === other.id &&
        step.text === other.text &&
        step.ticked === other.ticked
      );
    })
  );
}

function byDueDate(a: Task, b: Task): number {
  if (a.dueDate === b.dueDate) return 0;
  if (a.dueDate === null) return 1;
  if (b.dueDate === null) return -1;
  return a.dueDate < b.dueDate ? -1 : 1;
}

function byId(a: Task, b: Task): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
