import type { ChecklistItem } from "../domain/checklist-item.ts";

/**
 * Notes' checklist items; every call names the family, and an id of another family is never
 * found. Whether the caller sees an item's note is the domain's rule.
 */
export interface ChecklistRepository {
  /** The note's items, in their order. */
  listOf(familyId: string, noteId: string): ChecklistItem[];
  find(familyId: string, itemId: string): ChecklistItem | undefined;
  add(item: ChecklistItem): void;
  /** Saves the item's text, indent, tick, position, `updatedBy` and `updatedAt`. */
  update(item: ChecklistItem): void;
  /** Saves each item's position, as numbered by the domain. */
  renumber(items: readonly ChecklistItem[]): void;
  delete(familyId: string, itemId: string): void;
  /** Deletes the note's items, before the note itself is deleted. */
  deleteForNote(familyId: string, noteId: string): void;
  /** Replaces the note's items with `items`, as a restored version holds them. */
  replaceChecklistItems(familyId: string, noteId: string, items: readonly ChecklistItem[]): void;
}
