import { NoteSavedSince } from "../domain/errors.ts";
import type { FiledNote } from "../domain/filing.ts";
import { saved, seenBy, type NoteContent } from "../domain/note.ts";
import type { FilingRepository } from "../ports/filing-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteContentChanges } from "../ports/note-content-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * Saves a note's title and text, one version higher: its owner's own note, or any shared one, with
 * edit. A save started from an older version is refused, as it would overwrite a save its member
 * never saw (docs/notes/decisions/0003-version-check-on-save.md).
 */
export class SaveNote {
  readonly #notes: NoteRepository;
  readonly #filings: FilingRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: NoteChanges;
  readonly #contentChanges: NoteContentChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly filings: FilingRepository;
    readonly transactions: TransactionRunner;
    readonly changes: NoteChanges;
    readonly contentChanges: NoteContentChanges;
    readonly clock: Clock;
  }) {
    this.#notes = dependencies.notes;
    this.#filings = dependencies.filings;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#contentChanges = dependencies.contentChanges;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `NoteNotFound` for a note the member doesn't see, `InvalidNote` for bad content,
   * `NoteSavedSince` when the note was saved since `baseVersion`, saving nothing.
   */
  execute(actor: Actor, noteId: string, content: NoteContent, baseVersion: number): FiledNote {
    const note = this.#transactions.run(() => {
      const found = seenBy(this.#notes.find(actor.familyId, noteId), actor);
      const now = this.#clock.now();
      const changed = saved(found, content, baseVersion, actor.memberId, now);
      if (!this.#notes.saveContent(changed, baseVersion)) throw new NoteSavedSince();
      this.#contentChanges.contentChanged(actor.familyId, noteId, actor.memberId, now);
      return changed;
    });
    this.#changes.noteSaved(note);
    return { note, filing: this.#filings.find(actor.familyId, actor.memberId, noteId) };
  }
}
