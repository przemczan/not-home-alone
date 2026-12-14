import { randomUUID } from "node:crypto";
import { NoteSavedSince, NoteVersionNotFound } from "../domain/errors.ts";
import type { FiledNote } from "../domain/filing.ts";
import {
  firstKeptNumber,
  restoredChecklist,
  restoredNote,
  restoreVersion,
} from "../domain/note-version.ts";
import { seenBy } from "../domain/note.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { FilingRepository } from "../ports/filing-repository.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { NoteVersionRepository } from "../ports/note-version-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * Brings back a version of a note the member sees, with edit: its title, text and checklist items,
 * saved by the member, one version higher. The version it replaces stays in the history, and the
 * restore adds one of its own that nothing folds into (docs/notes/decisions/0004-version-history.md).
 */
export class RestoreNoteVersion {
  readonly #notes: NoteRepository;
  readonly #filings: FilingRepository;
  readonly #checklist: ChecklistRepository;
  readonly #versions: NoteVersionRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: NoteChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly filings: FilingRepository;
    readonly checklist: ChecklistRepository;
    readonly versions: NoteVersionRepository;
    readonly transactions: TransactionRunner;
    readonly changes: NoteChanges;
    readonly clock: Clock;
  }) {
    this.#notes = dependencies.notes;
    this.#filings = dependencies.filings;
    this.#checklist = dependencies.checklist;
    this.#versions = dependencies.versions;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `NoteNotFound` for a note the member doesn't see, `NoteVersionNotFound` for a version
   * that isn't in the note's history.
   */
  execute(actor: Actor, noteId: string, versionId: string): FiledNote {
    const note = this.#transactions.run(() => {
      const found = seenBy(this.#notes.find(actor.familyId, noteId), actor);
      const version = this.#versions.find(actor.familyId, noteId, versionId);
      if (version === undefined) throw new NoteVersionNotFound();
      const now = this.#clock.now();
      const changed = restoredNote(found, version, actor.memberId, now);
      // The transaction holds the note, so it is still at the version just read.
      if (!this.#notes.saveContent(changed, found.version)) throw new NoteSavedSince();
      this.#checklist.replaceChecklistItems(
        actor.familyId,
        noteId,
        restoredChecklist(
          this.#checklist.listOf(actor.familyId, noteId),
          version,
          actor.memberId,
          now,
        ),
      );
      const restore = restoreVersion(this.#versions.latestOf(actor.familyId, noteId), version, {
        id: randomUUID(),
        by: actor.memberId,
        at: now,
      });
      this.#versions.add(restore);
      this.#versions.dropOlderThan(actor.familyId, noteId, firstKeptNumber(restore.number));
      return changed;
    });
    this.#changes.noteSaved(note);
    return { note, filing: this.#filings.find(actor.familyId, actor.memberId, noteId) };
  }
}
