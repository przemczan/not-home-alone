import { NotNoteOwner } from "../domain/errors.ts";
import { canShare, seenBy, withSharing } from "../domain/note.ts";
import type { FiledNote } from "../domain/filing.ts";
import type { FilingRepository } from "../ports/filing-repository.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** Makes the owner's note private again; a private note stays as it is, with no event. */
export class MakeNotePrivate {
  readonly #notes: NoteRepository;
  readonly #filings: FilingRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: NoteChanges;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly filings: FilingRepository;
    readonly transactions: TransactionRunner;
    readonly changes: NoteChanges;
  }) {
    this.#notes = dependencies.notes;
    this.#filings = dependencies.filings;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
  }

  /** Throws `NoteNotFound` for a note the member doesn't see, `NotNoteOwner` for another's note. */
  execute(actor: Actor, noteId: string): FiledNote {
    const { note, filing, changed } = this.#transactions.run(() => {
      const ownFiling = this.#filings.find(actor.familyId, actor.memberId, noteId);
      const found = seenBy(this.#notes.find(actor.familyId, noteId), actor);
      if (!canShare(found, actor)) throw new NotNoteOwner();
      if (!found.shared) return { note: found, filing: ownFiling, changed: false };
      const hidden = withSharing(found, false);
      this.#notes.update(hidden);
      return { note: hidden, filing: ownFiling, changed: true };
    });
    if (changed) this.#changes.noteHidden(note);
    return { note, filing };
  }
}
