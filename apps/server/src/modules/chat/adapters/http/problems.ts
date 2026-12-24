import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { MediaProcessingBusy } from "../../../../platform/modules/index.ts";
import {
  ChatActionRefused,
  ChatError,
  ChatFileNotFound,
  ConversationClosed,
  ConversationNotFound,
  FileNotUsable,
  InvalidChatInput,
  InvalidMessageContent,
  InvalidPoll,
  InvalidVote,
  LinkNotAvailable,
  MemberNotFound,
  MessageNotFound,
  PollClosed,
  UnknownReaction,
} from "../../domain/errors.ts";

/** The reason a `validation-failed` problem gives for a member picked who is removed or unknown. */
export const MEMBER_NOT_FOUND_REASON = "member-not-found";
/** The reason a `validation-failed` problem gives for a reaction outside the fixed set. */
export const UNKNOWN_REACTION_REASON = "unknown-reaction";
/** The reason a `validation-failed` problem gives for a file that isn't the caller's own unclaimed upload. */
export const FILE_NOT_USABLE_REASON = "file-not-usable";
/** The reason a `validation-failed` problem gives for a link the sender doesn't see as available. */
export const LINK_NOT_AVAILABLE_REASON = "link-not-available";

/** The problem answered for a chat error or a busy media slot; any other error is left as it is. */
export function problemOf(error: unknown): unknown {
  // The member posts again later; nothing was posted, and the uploads wait for them.
  if (error instanceof MediaProcessingBusy) {
    return new HttpProblem(503, problemTypes.busy, {
      detail: error.message,
      headers: { "retry-after": String(error.retryAfterSeconds) },
    });
  }
  if (!(error instanceof ChatError)) return error;
  // A private room or direct message the caller isn't in is not found, as one that isn't there,
  // for a Parent or an admin too (docs/chat/spec.md#who-may-do-what).
  if (
    error instanceof ConversationNotFound ||
    error instanceof MessageNotFound ||
    error instanceof ChatFileNotFound
  ) {
    return new HttpProblem(404, problemTypes.notFound, { detail: error.message });
  }
  if (error instanceof ChatActionRefused) {
    return new HttpProblem(403, problemTypes.forbidden, { detail: error.message });
  }
  if (error instanceof ConversationClosed) {
    return new HttpProblem(409, problemTypes.conversationClosed, { detail: error.message });
  }
  if (error instanceof PollClosed) {
    return new HttpProblem(409, problemTypes.pollClosed, { detail: error.message });
  }
  if (error instanceof MemberNotFound) {
    return new HttpProblem(422, problemTypes.validationFailed, {
      detail: error.message,
      reasons: [MEMBER_NOT_FOUND_REASON],
    });
  }
  if (error instanceof UnknownReaction) {
    return new HttpProblem(422, problemTypes.validationFailed, {
      detail: error.message,
      reasons: [UNKNOWN_REACTION_REASON],
    });
  }
  if (
    error instanceof InvalidMessageContent ||
    error instanceof InvalidPoll ||
    error instanceof InvalidVote
  ) {
    return new HttpProblem(422, problemTypes.validationFailed, {
      detail: error.message,
      reasons: [error.reason],
    });
  }
  if (error instanceof FileNotUsable) {
    return new HttpProblem(422, problemTypes.validationFailed, {
      detail: error.message,
      reasons: [FILE_NOT_USABLE_REASON],
    });
  }
  if (error instanceof LinkNotAvailable) {
    return new HttpProblem(422, problemTypes.validationFailed, {
      detail: error.message,
      reasons: [LINK_NOT_AVAILABLE_REASON],
    });
  }
  // The contract's schemas check the lengths first, so this answers mostly a direct message to
  // oneself, a private room with nobody else, or a cursor no page gave.
  if (error instanceof InvalidChatInput) {
    return new HttpProblem(422, problemTypes.validationFailed, { reasons: [error.message] });
  }
  return error;
}

/** Runs a handler's work, answering a chat error with its problem. */
export async function answeringProblems<Result>(
  work: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw problemOf(error);
  }
}
