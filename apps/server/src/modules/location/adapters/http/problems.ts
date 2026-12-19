import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import {
  ChildWithoutControl,
  ControlNotAllowed,
  HistoryDeletionNotAllowed,
  InvalidHistoryRange,
  InvalidTemporaryShare,
  LocationError,
  LocationMemberNotAllowed,
  LocationMemberNotFound,
  NotSharedWithYou,
  SharedDevice,
  TemporaryShareNotFound,
} from "../../domain/errors.ts";

/** The problem answered for a location error; any other error is left as it is. */
export function problemOf(error: unknown): unknown {
  if (!(error instanceof LocationError)) return error;
  if (error instanceof LocationMemberNotAllowed) {
    return new HttpProblem(422, problemTypes.locationMemberNotAllowed, {
      detail: error.message,
      reasons: error.memberIds,
    });
  }
  if (error instanceof ChildWithoutControl) {
    return new HttpProblem(403, problemTypes.childWithoutControl, { detail: error.message });
  }
  if (error instanceof SharedDevice) {
    return new HttpProblem(403, problemTypes.sharedDevice, { detail: error.message });
  }
  if (error instanceof ControlNotAllowed || error instanceof HistoryDeletionNotAllowed) {
    return new HttpProblem(403, problemTypes.forbidden, { detail: error.message });
  }
  if (error instanceof NotSharedWithYou) {
    return new HttpProblem(403, problemTypes.notSharedWithYou, { detail: error.message });
  }
  if (error instanceof TemporaryShareNotFound || error instanceof LocationMemberNotFound) {
    return new HttpProblem(404, problemTypes.notFound, { detail: error.message });
  }
  if (error instanceof InvalidTemporaryShare || error instanceof InvalidHistoryRange) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  return error;
}

/** Runs a handler's work, answering a location error with its problem. */
export async function answeringProblems<Result>(
  work: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw problemOf(error);
  }
}
