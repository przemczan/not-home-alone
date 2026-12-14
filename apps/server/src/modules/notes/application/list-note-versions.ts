import type { NoteVersionEntry } from "../domain/note-version.ts";
import { seenBy } from "../domain/note.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { NoteVersionRepository } from "../ports/note-version-repository.ts";
import type { Actor } from "./actor.ts";

/**
 * A note's history, newest first: whoever sees the note sees it, so a note made private hides its
 * history from everyone but its owner (docs/notes/decisions/0004-version-history.md).
 */
export class ListNoteVersions {
  readonly #notes: NoteRepository;
  readonly #versions: NoteVersionRepository;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly versions: NoteVersionRepository;
  }) {
    this.#notes = dependencies.notes;
    this.#versions = dependencies.versions;
  }

  /** Throws `NoteNotFound` for a note the member doesn't see. */
  execute(actor: Actor, noteId: string): NoteVersionEntry[] {
    seenBy(this.#notes.find(actor.familyId, noteId), actor);
    return this.#versions.listOf(actor.familyId, noteId);
  }
}
