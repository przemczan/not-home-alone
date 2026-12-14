import { NoteVersionNotFound } from "../domain/errors.ts";
import type { NoteVersion } from "../domain/note-version.ts";
import { seenBy } from "../domain/note.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { NoteVersionRepository } from "../ports/note-version-repository.ts";
import type { Actor } from "./actor.ts";

/** One version of a note the member sees, with its text and checklist items. */
export class GetNoteVersion {
  readonly #notes: NoteRepository;
  readonly #versions: NoteVersionRepository;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly versions: NoteVersionRepository;
  }) {
    this.#notes = dependencies.notes;
    this.#versions = dependencies.versions;
  }

  /**
   * Throws `NoteNotFound` for a note the member doesn't see, `NoteVersionNotFound` for a version
   * that isn't in the note's history: another note's, or one dropped as too old.
   */
  execute(actor: Actor, noteId: string, versionId: string): NoteVersion {
    seenBy(this.#notes.find(actor.familyId, noteId), actor);
    const version = this.#versions.find(actor.familyId, noteId, versionId);
    if (version === undefined) throw new NoteVersionNotFound();
    return version;
  }
}
