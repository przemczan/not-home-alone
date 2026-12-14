import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { InvalidOccurrenceRange } from "../../application/occurrence-range.ts";
import {
  BirthYearNotAllowed,
  CalendarActionNotAllowed,
  CalendarError,
  CalendarEventNotFound,
  EventAlreadyShared,
  EventEndsBeforeStart,
  InvalidEvent,
  InvalidReminderChoice,
  OccurrenceNotFound,
  ParticipantNotAllowed,
  RepeatNotOnStart,
} from "../../domain/errors.ts";

/** The problem answered for a calendar error; any other error is left as it is. */
export function problemOf(error: unknown): unknown {
  if (!(error instanceof CalendarError)) return error;
  if (error instanceof CalendarEventNotFound || error instanceof OccurrenceNotFound) {
    return new HttpProblem(404, problemTypes.notFound, { detail: error.message });
  }
  if (error instanceof CalendarActionNotAllowed) {
    return new HttpProblem(403, problemTypes.forbidden, { detail: error.message });
  }
  if (error instanceof EventEndsBeforeStart) {
    return new HttpProblem(400, problemTypes.eventEndsBeforeStart, { detail: error.message });
  }
  if (error instanceof RepeatNotOnStart) {
    return new HttpProblem(400, problemTypes.repeatNotOnStart, { detail: error.message });
  }
  if (error instanceof BirthYearNotAllowed) {
    return new HttpProblem(400, problemTypes.birthYearNotAllowed, { detail: error.message });
  }
  if (error instanceof ParticipantNotAllowed) {
    return new HttpProblem(400, problemTypes.participantNotAllowed, { detail: error.message });
  }
  if (error instanceof EventAlreadyShared) {
    return new HttpProblem(400, problemTypes.eventAlreadyShared, { detail: error.message });
  }
  // The contract's schemas check each field alone; whether they fit together is the domain's.
  if (
    error instanceof InvalidEvent ||
    error instanceof InvalidOccurrenceRange ||
    error instanceof InvalidReminderChoice
  ) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  return error;
}

/** Runs a handler's work, answering a calendar error with its problem. */
export async function answeringProblems<Result>(
  work: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw problemOf(error);
  }
}
