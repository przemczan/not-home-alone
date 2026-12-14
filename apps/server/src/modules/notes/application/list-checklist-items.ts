import type { ChecklistItem } from "../domain/checklist-item.ts";
import { seenBy } from "../domain/note.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { Actor } from "./actor.ts";

/** The items of a note's checklist the member sees, in their order. */
export class ListChecklistItems {
  readonly #notes: NoteRepository;
  readonly #checklist: ChecklistRepository;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly checklist: ChecklistRepository;
  }) {
    this.#notes = dependencies.notes;
    this.#checklist = dependencies.checklist;
  }

  /** Throws `NoteNotFound` for a note the member doesn't see. */
  execute(actor: Actor, noteId: string): ChecklistItem[] {
    seenBy(this.#notes.find(actor.familyId, noteId), actor);
    return this.#checklist.listOf(actor.familyId, noteId);
  }
}
