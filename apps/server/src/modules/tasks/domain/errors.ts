/** A tasks rule refused the request; the HTTP adapter maps each kind to its problem. */
export abstract class TasksError extends Error {}

/** A title, description or step text breaks the text rules (docs/tasks/spec.md, A task). */
export class InvalidTaskText extends TasksError {
  override readonly name = "InvalidTaskText";
}

/**
 * A repeat the rules refuse: one with no due date, a weekly one with no weekday, or one ending
 * before the due date (docs/tasks/decisions/0010-recurring-as-built.md).
 */
export class InvalidRepeat extends TasksError {
  override readonly name = "InvalidRepeat";
}

/** A due time without a due day, which a task can't have (docs/tasks/decisions/0006-reminders.md). */
export class DueTimeNeedsDate extends TasksError {
  override readonly name = "DueTimeNeedsDate";
  constructor() {
    super("A due time needs a due date.");
  }
}

/**
 * No task with the id that the caller may see. A task of another family, or another member's
 * private task, is not found either, so no answer tells which ids exist
 * (docs/tasks/decisions/0007-private-tasks.md).
 */
export class TaskNotFound extends TasksError {
  override readonly name = "TaskNotFound";
  constructor() {
    super("There is no such task.");
  }
}

/** No step with the id on the task's checklist. */
export class ChecklistStepNotFound extends TasksError {
  override readonly name = "ChecklistStepNotFound";
  constructor() {
    super("There is no such checklist step.");
  }
}

/**
 * The caller sees the task but may not do this to it, by the rules of
 * docs/tasks/decisions/0008-edit-and-delete.md.
 */
export class TaskActionNotAllowed extends TasksError {
  override readonly name = "TaskActionNotAllowed";
  constructor() {
    super("You may not do this to the task.");
  }
}

/**
 * The task can't be given to this member: they have none on tasks, were removed or are unknown, or
 * the task is private, so stays given to its owner (docs/tasks/decisions/0005-giving-tasks.md).
 */
export class AssigneeNotAllowed extends TasksError {
  override readonly name = "AssigneeNotAllowed";
  constructor() {
    super("The task can't be given to this member.");
  }
}

/** A Completed cursor this module never answered, so a client can't page from a made-up place. */
export class InvalidTaskCursor extends TasksError {
  override readonly name = "InvalidTaskCursor";
  constructor() {
    super("The cursor is not one this list answered.");
  }
}

/**
 * The task isn't in the state the action needs: approving or sending back a task that isn't
 * waiting for approval, undoing an open task, or changing a done task's points
 * (docs/tasks/decisions/0011-approval-and-points-as-built.md). Most often another member acted
 * first, so the caller reads the task again.
 */
export class TaskStateChanged extends TasksError {
  override readonly name = "TaskStateChanged";
  constructor(message = "The task changed: it isn't in the state this needs.") {
    super(message);
  }
}

/**
 * Points above 0 on a task while Rewards is off, as nothing would add them
 * (docs/rewards/spec.md, While Rewards is off).
 */
export class PointsNeedRewards extends TasksError {
  override readonly name = "PointsNeedRewards";
  constructor() {
    super("A task can't have points while Rewards is off.");
  }
}

/** A private task always has 0 points, its owner a Parent too (tasks 0011). */
export class PrivateTaskPoints extends TasksError {
  override readonly name = "PrivateTaskPoints";
  constructor() {
    super("A private task has no points.");
  }
}

/** A comment's body the rules refuse: empty once trimmed, or over 2000 characters. */
export class InvalidComment extends TasksError {
  override readonly name = "InvalidComment";
}

/**
 * No comment with the id on the task, or the task isn't one the caller sees, so no answer tells
 * which comments exist.
 */
export class CommentNotFound extends TasksError {
  override readonly name = "CommentNotFound";
  constructor() {
    super("There is no such comment.");
  }
}

/** Only a comment's author, a Parent or an admin deletes it. */
export class CommentDeleteNotAllowed extends TasksError {
  override readonly name = "CommentDeleteNotAllowed";
  constructor() {
    super("You may not delete this comment.");
  }
}

/** A comment mentions an id that isn't a member of the family; a removed member still is one. */
export class UnknownMention extends TasksError {
  override readonly name = "UnknownMention";
  constructor() {
    super("The comment mentions someone who isn't a member of the family.");
  }
}

/** A reminder setting the rules refuse: a time that isn't `HH:MM`, or minutes not among the choices. */
export class InvalidReminderSetting extends TasksError {
  override readonly name = "InvalidReminderSetting";
}
