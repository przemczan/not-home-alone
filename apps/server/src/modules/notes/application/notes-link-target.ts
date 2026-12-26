import type {
  LinkedItem,
  LinkTargetContext,
  ModuleLinkTarget,
} from "../../../platform/modules/index.ts";
import { linkTitleOf } from "../domain/note-link-title.ts";
import { notePath } from "../domain/note-path.ts";
import type { NoteRepository } from "../ports/note-repository.ts";

/**
 * How links to notes resolve (docs/modules/decisions/0017-links-as-built.md): only a shared note
 * answers, to every member. A private note answers nothing, its owner included, as a link to it
 * would be one the family can't open, and a note made private again stops resolving at once.
 */
export class NotesLinkTarget implements ModuleLinkTarget {
  readonly #notes: NoteRepository;

  constructor(notes: NoteRepository) {
    this.#notes = notes;
  }

  resolve({ familyId, itemId }: LinkTargetContext): LinkedItem | undefined {
    const note = this.#notes.find(familyId, itemId);
    if (note === undefined || !note.shared) return undefined;
    return { title: linkTitleOf(note), path: notePath(note.id) };
  }
}
