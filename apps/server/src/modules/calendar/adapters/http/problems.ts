import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { InvalidOccurrenceRange } from "../../application/occurrence-range.ts";
import {
  BirthYearNotAllowed,
  CalendarActionNotAllowed,
  CalendarError,
  CalendarEventNotFound,
  CommentDeleteNotAllowed,
  CommentNotFound,
  EventAlreadyShared,
  EventEndsBeforeStart,
  FeedLinkNotFound,
  FeedLinksAdminOnly,
  FeedRequestsLimited,
  InvalidComment,
  InvalidEvent,
  InvalidReminderChoice,
  InvalidSearchCursor,
  OccurrenceNotFound,
  ParticipantNotAllowed,
  PlaceLinkNotAvailable,
  RepeatNotOnStart,
  UnknownMention,
} from "../../domain/errors.ts";

/** The reason a `validation-failed` problem gives for a place link the saver doesn't see as available. */
export const LINK_NOT_AVAILABLE_REASON = "link-not-available";

/** The problem answered for a calendar error; any other error is left as it is. */
export function problemOf(error: unknown): unknown {
  if (!(error instanceof CalendarError)) return error;
  if (
    error instanceof CalendarEventNotFound ||
    error instanceof OccurrenceNotFound ||
    error instanceof CommentNotFound ||
    error instanceof FeedLinkNotFound
  ) {
    return new HttpProblem(404, problemTypes.notFound, { detail: error.message });
  }
  if (
    error instanceof CalendarActionNotAllowed ||
    error instanceof CommentDeleteNotAllowed ||
    error instanceof FeedLinksAdminOnly
  ) {
    return new HttpProblem(403, problemTypes.forbidden, { detail: error.message });
  }
  if (error instanceof FeedRequestsLimited) {
    return new HttpProblem(429, problemTypes.rateLimited, {
      detail: error.message,
      headers: { "retry-after": String(Math.ceil(error.retryAfterMs / 1000)) },
    });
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
  if (error instanceof UnknownMention) {
    return new HttpProblem(422, problemTypes.unknownMention, { detail: error.message });
  }
  // A comment's body is checked here alone, so an empty or too long one answers 422 as an unknown
  // mention does (docs/calendar/spec.md, Comments).
  if (error instanceof InvalidComment) {
    return new HttpProblem(422, problemTypes.validationFailed, { reasons: [error.message] });
  }
  if (error instanceof PlaceLinkNotAvailable) {
    return new HttpProblem(400, problemTypes.validationFailed, {
      detail: error.message,
      reasons: [LINK_NOT_AVAILABLE_REASON],
    });
  }
  // The contract's schemas check each field alone; whether they fit together is the domain's.
  if (
    error instanceof InvalidEvent ||
    error instanceof InvalidOccurrenceRange ||
    error instanceof InvalidReminderChoice ||
    error instanceof InvalidSearchCursor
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
