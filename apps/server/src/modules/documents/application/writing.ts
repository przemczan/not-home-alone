import type { Clock } from "../ports/clock.ts";
import type { DocumentChanges } from "../ports/document-changes.ts";
import type { DocumentFiles, PreparedFiles } from "../ports/document-files.ts";
import type { DocumentRepository } from "../ports/document-repository.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { RemindersInStep } from "./reminders-in-step.ts";
import type { SeenDocuments } from "./seen-documents.ts";

/** What the use cases that change documents work with. */
export interface Writing {
  readonly seen: SeenDocuments;
  readonly documents: DocumentRepository;
  readonly members: Members;
  readonly files: DocumentFiles;
  readonly transactions: TransactionRunner;
  readonly changes: DocumentChanges;
  readonly reminders: RemindersInStep;
  readonly clock: Clock;
}

/**
 * Runs a change with the files prepared for it: its work claims them in one transaction with its
 * own writes, and a change that fails leaves none of the files made and the uploads unclaimed.
 */
export function changeWithFiles<Result>(
  transactions: TransactionRunner,
  prepared: PreparedFiles,
  work: () => Result,
): Result {
  let result: Result;
  try {
    result = transactions.run(() => {
      const worked = work();
      prepared.claim();
      return worked;
    });
  } catch (error) {
    prepared.discard();
    throw error;
  }
  prepared.committed();
  return result;
}
