import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import {
  AssigneeNotAllowed,
  ChecklistStepNotFound,
  CommentDeleteNotAllowed,
  CommentNotFound,
  DueTimeNeedsDate,
  InvalidComment,
  InvalidPointsAdjustment,
  InvalidReminderSetting,
  InvalidRepeat,
  InvalidReward,
  InvalidTaskCursor,
  InvalidTaskText,
  MemberNotFound,
  NotEnoughPoints,
  PrivateTaskPoints,
  PurchaseAlreadyDecided,
  PurchaseNotFound,
  RewardNotFound,
  RewardSwitchedOff,
  TaskActionNotAllowed,
  TaskNotFound,
  TasksError,
  TaskStateChanged,
  UnknownMention,
} from "../../domain/errors.ts";

/** The problem answered for a tasks error; any other error is left as it is. */
export function problemOf(error: unknown): unknown {
  if (!(error instanceof TasksError)) return error;
  if (
    error instanceof TaskNotFound ||
    error instanceof ChecklistStepNotFound ||
    error instanceof MemberNotFound ||
    error instanceof RewardNotFound ||
    error instanceof PurchaseNotFound ||
    error instanceof CommentNotFound
  ) {
    return new HttpProblem(404, problemTypes.notFound, { detail: error.message });
  }
  if (error instanceof TaskActionNotAllowed || error instanceof CommentDeleteNotAllowed) {
    return new HttpProblem(403, problemTypes.forbidden, { detail: error.message });
  }
  if (error instanceof AssigneeNotAllowed) {
    return new HttpProblem(422, problemTypes.assigneeNotAllowed, { detail: error.message });
  }
  if (error instanceof UnknownMention) {
    return new HttpProblem(422, problemTypes.unknownMention, { detail: error.message });
  }
  if (error instanceof TaskStateChanged) {
    return new HttpProblem(409, problemTypes.taskStateChanged, { detail: error.message });
  }
  if (error instanceof NotEnoughPoints) {
    return new HttpProblem(409, problemTypes.notEnoughPoints, { detail: error.message });
  }
  if (error instanceof RewardSwitchedOff) {
    return new HttpProblem(409, problemTypes.rewardSwitchedOff, { detail: error.message });
  }
  if (error instanceof PurchaseAlreadyDecided) {
    return new HttpProblem(409, problemTypes.purchaseAlreadyDecided, { detail: error.message });
  }
  // The schemas can't see whether the task is private, which a change keeps.
  if (error instanceof PrivateTaskPoints) {
    return new HttpProblem(422, problemTypes.validationFailed, { reasons: [error.message] });
  }
  // The schemas check the amount and reason first, so this answers only a rule they lack.
  if (error instanceof InvalidPointsAdjustment) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  // The schemas can't see the task's due date a change keeps, so this one is the domain's alone.
  if (error instanceof DueTimeNeedsDate) {
    return new HttpProblem(422, problemTypes.validationFailed, { reasons: [error.message] });
  }
  // The contract's schemas check the texts first, so this answers only a rule they lack.
  if (error instanceof InvalidTaskText) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  // The schemas check each rule's own fields; whether it fits the task's due date is the domain's.
  if (error instanceof InvalidRepeat) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  // The contract's schemas check a reward's texts and cost first, so this answers only a rule they lack.
  if (error instanceof InvalidReward) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  // A comment's body is checked here alone, so an empty or too long one answers 422 as an unknown
  // mention does (docs/tasks/spec.md, Comments).
  if (error instanceof InvalidComment) {
    return new HttpProblem(422, problemTypes.validationFailed, { reasons: [error.message] });
  }
  // The contract's schema checks the setting first, so this answers only a rule it lacks.
  if (error instanceof InvalidReminderSetting) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  if (error instanceof InvalidTaskCursor) {
    return new HttpProblem(400, problemTypes.badRequest, { detail: error.message });
  }
  return error;
}

/** Runs a handler's work, answering a tasks error with its problem. */
export async function answeringProblems<Result>(
  work: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw problemOf(error);
  }
}
