import type { FiledNote } from "../domain/filing.ts";
import { seenBy } from "../domain/note.ts";
import type { FilingRepository } from "../ports/filing-repository.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { Actor } from "./actor.ts";

/** A note with its whole text and the member's own filing of it. */
export class GetNote {
  readonly #notes: NoteRepository;
  readonly #filings: FilingRepository;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly filings: FilingRepository;
  }) {
    this.#notes = dependencies.notes;
    this.#filings = dependencies.filings;
  }

  /** Throws `NoteNotFound` for a note the member doesn't see. */
  execute(actor: Actor, noteId: string): FiledNote {
    const note = seenBy(this.#notes.find(actor.familyId, noteId), actor);
    return { note, filing: this.#filings.find(actor.familyId, actor.memberId, noteId) };
  }
}
