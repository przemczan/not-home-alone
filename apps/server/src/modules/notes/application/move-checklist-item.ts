import { moveAfter, type ChecklistItem } from "../domain/checklist-item.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteContentChanges } from "../ports/note-content-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { seenItem } from "./seen-item.ts";

/**
 * Moves a checklist item within its checklist, with edit; the note's version and last saved stay.
 * A move to where the item is already changes nothing and tells no one.
 */
export class MoveChecklistItem {
  readonly #notes: NoteRepository;
  readonly #checklist: ChecklistRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: NoteChanges;
  readonly #contentChanges: NoteContentChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly checklist: ChecklistRepository;
    readonly transactions: TransactionRunner;
    readonly changes: NoteChanges;
    readonly contentChanges: NoteContentChanges;
    readonly clock: Clock;
  }) {
    this.#notes = dependencies.notes;
    this.#checklist = dependencies.checklist;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#contentChanges = dependencies.contentChanges;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `ChecklistItemNotFound` for an item of a note the member doesn't see,
   * `InvalidChecklistItem` for an item to go after that isn't on its checklist, or is the item.
   */
  execute(actor: Actor, itemId: string, afterItemId: string | null): ChecklistItem {
    const { note, item, changed } = this.#transactions.run(() => {
      const found = seenItem(this.#notes, this.#checklist, actor, itemId);
      const now = this.#clock.now();
      const { items, moved } = moveAfter(
        this.#checklist.listOf(actor.familyId, found.note.id),
        itemId,
        afterItemId,
        actor.memberId,
        now,
      );
      if (moved.changed) {
        this.#checklist.update(moved.item);
        this.#checklist.renumber(items.filter((each) => each.id !== itemId));
        this.#contentChanges.contentChanged(actor.familyId, found.note.id, actor.memberId, now);
      }
      return { ...moved, note: found.note };
    });
    if (changed) this.#changes.checklistItemMoved(note, item.id);
    return item;
  }
}
