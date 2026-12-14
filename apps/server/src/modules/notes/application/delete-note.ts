import { NoteDeletionRefused } from "../domain/errors.ts";
import { canDelete, seenBy } from "../domain/note.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { FilingRepository } from "../ports/filing-repository.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { NoteVersionRepository } from "../ports/note-version-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * Deletes a note for good, with its history: by its owner, or by a Parent or an admin once it is
 * shared.
 */
export class DeleteNote {
  readonly #notes: NoteRepository;
  readonly #filings: FilingRepository;
  readonly #checklist: ChecklistRepository;
  readonly #versions: NoteVersionRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: NoteChanges;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly filings: FilingRepository;
    readonly checklist: ChecklistRepository;
    readonly versions: NoteVersionRepository;
    readonly transactions: TransactionRunner;
    readonly changes: NoteChanges;
  }) {
    this.#notes = dependencies.notes;
    this.#filings = dependencies.filings;
    this.#checklist = dependencies.checklist;
    this.#versions = dependencies.versions;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
  }

  /**
   * Throws `NoteNotFound` for a note the member doesn't see, `NoteDeletionRefused` for a shared
   * note of another member that a Child deletes.
   */
  execute(actor: Actor, noteId: string): void {
    const deleted = this.#transactions.run(() => {
      const found = seenBy(this.#notes.find(actor.familyId, noteId), actor);
      if (!canDelete(found, actor)) throw new NoteDeletionRefused();
      this.#filings.deleteForNote(actor.familyId, noteId);
      this.#checklist.deleteForNote(actor.familyId, noteId);
      this.#versions.deleteForNote(actor.familyId, noteId);
      this.#notes.delete(actor.familyId, noteId);
      return found;
    });
    this.#changes.noteDeleted(deleted);
  }
}
