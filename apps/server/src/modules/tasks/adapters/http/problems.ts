import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import {
  AssigneeNotAllowed,
  ChecklistStepNotFound,
  DueTimeNeedsDate,
  InvalidRepeat,
  InvalidTaskCursor,
  InvalidTaskText,
  TaskActionNotAllowed,
  TaskNotFound,
  TasksError,
} from "../../domain/errors.ts";

/** The problem answered for a tasks error; any other error is left as it is. */
export function problemOf(error: unknown): unknown {
  if (!(error instanceof TasksError)) return error;
  if (error instanceof TaskNotFound || error instanceof ChecklistStepNotFound) {
    return new HttpProblem(404, problemTypes.notFound, { detail: error.message });
  }
  if (error instanceof TaskActionNotAllowed) {
    return new HttpProblem(403, problemTypes.forbidden, { detail: error.message });
  }
  if (error instanceof AssigneeNotAllowed) {
    return new HttpProblem(422, problemTypes.assigneeNotAllowed, { detail: error.message });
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
