import { randomUUID } from "node:crypto";
import { NoteNotFound } from "../domain/errors.ts";
import { firstKeptNumber, recordedSave, snapshotOf } from "../domain/note-version.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { NoteContentChanges } from "../ports/note-content-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { NoteVersionRepository } from "../ports/note-version-repository.ts";

/**
 * Keeps a note's history (docs/notes/decisions/0004-version-history.md): each change to its content
 * folds into the member's latest version or adds one, dropping the oldest past the last 20. Runs in
 * the caller's transaction, so the version is kept or rolled back with the change.
 */
export class RecordVersion implements NoteContentChanges {
  readonly #notes: NoteRepository;
  readonly #checklist: ChecklistRepository;
  readonly #versions: NoteVersionRepository;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly checklist: ChecklistRepository;
    readonly versions: NoteVersionRepository;
  }) {
    this.#notes = dependencies.notes;
    this.#checklist = dependencies.checklist;
    this.#versions = dependencies.versions;
  }

  /** Throws `NoteNotFound` for a note that isn't the family's, which the caller has just read. */
  contentChanged(familyId: string, noteId: string, by: string, at: Date): void {
    const note = this.#notes.find(familyId, noteId);
    if (note === undefined) throw new NoteNotFound();
    const snapshot = snapshotOf(note, this.#checklist.listOf(familyId, noteId));
    const recorded = recordedSave(
      this.#versions.latestOf(familyId, noteId),
      { familyId, noteId },
      snapshot,
      { id: randomUUID(), by, at },
    );
    if (recorded.change === "folded") this.#versions.update(recorded.version);
    if (recorded.change === "added") {
      this.#versions.add(recorded.version);
      this.#versions.dropOlderThan(familyId, noteId, firstKeptNumber(recorded.version.number));
    }
  }
}
