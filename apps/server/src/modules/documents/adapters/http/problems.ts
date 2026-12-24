import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { MediaProcessingBusy } from "../../../../platform/modules/index.ts";
import {
  DocumentActionRefused,
  DocumentChangedSince,
  DocumentFileNotFound,
  DocumentNotFound,
  FileTypeNotSupported,
  InvalidDocument,
} from "../../domain/errors.ts";

/** The reason a `validation-failed` problem gives, before the file's id, for no photo or PDF. */
export const FILE_TYPE_NOT_SUPPORTED_REASON = "file-type-not-supported";

/** The problem answered for an error of Documents or a busy media slot; any other is left as it is. */
export function problemOf(error: unknown): unknown {
  // The member saves again later; nothing was saved, and the uploads wait for them.
  if (error instanceof MediaProcessingBusy) {
    return new HttpProblem(503, problemTypes.busy, {
      detail: error.message,
      headers: { "retry-after": String(error.retryAfterSeconds) },
    });
  }
  if (error instanceof DocumentNotFound || error instanceof DocumentFileNotFound) {
    return new HttpProblem(404, problemTypes.notFound, { detail: error.message });
  }
  if (error instanceof DocumentActionRefused) {
    return new HttpProblem(403, problemTypes.forbidden, { detail: error.message });
  }
  if (error instanceof DocumentChangedSince) {
    return new HttpProblem(409, problemTypes.documentChangedSince, {
      detail: error.message,
      reasons: [String(error.currentVersion)],
    });
  }
  if (error instanceof FileTypeNotSupported) {
    return new HttpProblem(422, problemTypes.validationFailed, {
      detail: error.message,
      reasons: [FILE_TYPE_NOT_SUPPORTED_REASON, error.fileId],
    });
  }
  if (error instanceof InvalidDocument) {
    return new HttpProblem(422, problemTypes.validationFailed, {
      detail: error.message,
      reasons: [error.reason],
    });
  }
  return error;
}

/** Runs a handler's work, answering an error of Documents with its problem. */
export async function answeringProblems<Result>(
  work: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw problemOf(error);
  }
}
