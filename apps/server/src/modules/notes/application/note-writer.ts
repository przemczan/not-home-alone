import type { ItemMadeThrough, TextWriter } from "../../../platform/modules/index.ts";
import type { ChecklistItem } from "../domain/checklist-item.ts";
import type { Note } from "../domain/note.ts";

/**
 * Who wrote a note's title and text, with the checklist items shown in it: anyone but the reader
 * who had a hand in it, its owner first, so another member's words are never taken for theirs.
 */
export function noteWriter(
  note: Note,
  items: readonly ChecklistItem[],
  readerId: string,
  madeThrough: ItemMadeThrough | undefined,
): TextWriter {
  const writers = [note.ownerId, note.updatedBy, ...items.map((item) => item.updatedBy)];
  return {
    kind: "member",
    memberId: writers.find((memberId) => memberId !== readerId) ?? readerId,
    madeThrough,
  };
}
