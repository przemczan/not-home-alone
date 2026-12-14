import type { NoteSummary } from "../domain/note.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { Actor } from "./actor.ts";

/** The member's own notes and the family's shared ones, last updated first. */
export class ListNotes {
  readonly #notes: NoteRepository;

  constructor(notes: NoteRepository) {
    this.#notes = notes;
  }

  execute(actor: Actor): NoteSummary[] {
    return this.#notes.listSeenBy(actor.familyId, actor.memberId);
  }
}
