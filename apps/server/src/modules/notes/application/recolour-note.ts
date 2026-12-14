import type { FiledNote } from "../domain/filing.ts";
import { recoloured, seenBy } from "../domain/note.ts";
import type { FilingRepository } from "../ports/filing-repository.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * Sets a note's colour, the same for every member: its owner's own note, or any shared one, with
 * edit, as for saving its content. Not a save, so the note's last updated stays.
 */
export class RecolourNote {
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

  /**
   * Throws `NoteNotFound` for a note the member doesn't see, `InvalidNote` for a colour the rules
   * refuse. The same colour again changes nothing and sends no event.
   */
  execute(actor: Actor, noteId: string, colour: string | null): FiledNote {
    const { note, changed } = this.#transactions.run(() => {
      const found = seenBy(this.#notes.find(actor.familyId, noteId), actor);
      if (found.colour === colour) return { note: found, changed: false };
      const recolouredNote = recoloured(found, colour);
      this.#notes.update(recolouredNote);
      return { note: recolouredNote, changed: true };
    });
    if (changed) this.#changes.noteRecoloured(note);
    return { note, filing: this.#filings.find(actor.familyId, actor.memberId, noteId) };
  }
}
