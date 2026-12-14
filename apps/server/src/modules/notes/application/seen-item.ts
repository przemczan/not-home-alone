import type { ChecklistItem } from "../domain/checklist-item.ts";
import { ChecklistItemNotFound } from "../domain/errors.ts";
import { canSee, type Note } from "../domain/note.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { Actor } from "./actor.ts";

/**
 * The checklist item with its note, if the member sees the note: the one gate of every use of an
 * item by id. Throws `ChecklistItemNotFound` for an item that isn't the family's, and for an item
 * of another member's private note, so no answer tells that one exists.
 */
export function seenItem(
  notes: NoteRepository,
  checklist: ChecklistRepository,
  actor: Actor,
  itemId: string,
): { readonly item: ChecklistItem; readonly note: Note } {
  const item = checklist.find(actor.familyId, itemId);
  if (item === undefined) throw new ChecklistItemNotFound();
  const note = notes.find(actor.familyId, item.noteId);
  if (note === undefined || !canSee(note, actor)) throw new ChecklistItemNotFound();
  return { item, note };
}
