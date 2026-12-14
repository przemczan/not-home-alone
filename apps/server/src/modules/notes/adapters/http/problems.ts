import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import {
  FolderNotFound,
  InvalidFolder,
  InvalidNote,
  NoteDeletionRefused,
  NoteNotFound,
  NotesError,
  NotNoteOwner,
} from "../../domain/errors.ts";

/** The problem answered for a notes error; any other error is left as it is. */
export function problemOf(error: unknown): unknown {
  if (!(error instanceof NotesError)) return error;
  if (error instanceof NoteNotFound || error instanceof FolderNotFound) {
    return new HttpProblem(404, problemTypes.notFound, { detail: error.message });
  }
  if (error instanceof NotNoteOwner || error instanceof NoteDeletionRefused) {
    return new HttpProblem(403, problemTypes.forbidden, { detail: error.message });
  }
  // The contract's schemas check the lengths first, so this answers mostly a note left empty.
  if (error instanceof InvalidNote || error instanceof InvalidFolder) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  return error;
}

/** Runs a handler's work, answering a notes error with its problem. */
export async function answeringProblems<Result>(
  work: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw problemOf(error);
  }
}
