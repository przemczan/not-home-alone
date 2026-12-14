import { seenBy, type Note } from "../domain/note.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { Actor } from "./actor.ts";

/** A note with its whole text. */
export class GetNote {
  readonly #notes: NoteRepository;

  constructor(notes: NoteRepository) {
    this.#notes = notes;
  }

  /** Throws `NoteNotFound` for a note the member doesn't see. */
  execute(actor: Actor, noteId: string): Note {
    return seenBy(this.#notes.find(actor.familyId, noteId), actor);
  }
}
