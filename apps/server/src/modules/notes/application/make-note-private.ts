import { NotNoteOwner } from "../domain/errors.ts";
import { canShare, seenBy, withSharing, type Note } from "../domain/note.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** Makes the owner's note private again; a private note stays as it is, with no event. */
export class MakeNotePrivate {
  readonly #notes: NoteRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: NoteChanges;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly transactions: TransactionRunner;
    readonly changes: NoteChanges;
  }) {
    this.#notes = dependencies.notes;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
  }

  /** Throws `NoteNotFound` for a note the member doesn't see, `NotNoteOwner` for another's note. */
  execute(actor: Actor, noteId: string): Note {
    const { note, changed } = this.#transactions.run(() => {
      const found = seenBy(this.#notes.find(actor.familyId, noteId), actor);
      if (!canShare(found, actor)) throw new NotNoteOwner();
      if (!found.shared) return { note: found, changed: false };
      const hidden = withSharing(found, false);
      this.#notes.update(hidden);
      return { note: hidden, changed: true };
    });
    if (changed) this.#changes.noteHidden(note);
    return note;
  }
}
