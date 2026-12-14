import type { Filing, FiledNote } from "../domain/filing.ts";
import { seenBy } from "../domain/note.ts";
import type { Clock } from "../ports/clock.ts";
import type { FilingRepository } from "../ports/filing-repository.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** What filing a note needs: the notes, the member's filings and the clock. */
export interface FilingDependencies {
  readonly notes: NoteRepository;
  readonly filings: FilingRepository;
  readonly transactions: TransactionRunner;
  readonly changes: NoteChanges;
  readonly clock: Clock;
}

/**
 * Changes the member's own filing of a note they see, by `change`, which may refuse it by throwing.
 * Filing needs view only (docs/notes/decisions/0005-edit-and-delete.md); only the member hears of
 * it. Throws `NoteNotFound` for a note the member doesn't see.
 */
export function refile(
  dependencies: FilingDependencies,
  actor: Actor,
  noteId: string,
  change: (filing: Filing, at: Date) => Filing,
): FiledNote {
  const { notes, filings, transactions, changes, clock } = dependencies;
  const filed = transactions.run(() => {
    const note = seenBy(notes.find(actor.familyId, noteId), actor);
    const at = clock.now();
    const filing = change(filings.find(actor.familyId, actor.memberId, noteId), at);
    filings.save(actor.familyId, actor.memberId, noteId, filing, at);
    return { note, filing };
  });
  changes.noteFiled(noteId, actor.memberId);
  return filed;
}
