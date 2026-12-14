import { saved, seenBy, type Note, type NoteContent } from "../domain/note.ts";
import type { Clock } from "../ports/clock.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** Saves a note's title and text: its owner's own note, or any shared one, with edit. */
export class SaveNote {
  readonly #notes: NoteRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: NoteChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly transactions: TransactionRunner;
    readonly changes: NoteChanges;
    readonly clock: Clock;
  }) {
    this.#notes = dependencies.notes;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /** Throws `NoteNotFound` for a note the member doesn't see, `InvalidNote` for bad content. */
  execute(actor: Actor, noteId: string, content: NoteContent): Note {
    const note = this.#transactions.run(() => {
      const found = seenBy(this.#notes.find(actor.familyId, noteId), actor);
      const changed = saved(found, content, actor.memberId, this.#clock.now());
      this.#notes.update(changed);
      return changed;
    });
    this.#changes.noteSaved(note);
    return note;
  }
}
