import { untick, type ChecklistItem } from "../domain/checklist-item.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { seenItem } from "./seen-item.ts";

/**
 * Unticks a checklist item, whoever ticked it, with edit. Unticking an item not ticked changes
 * nothing and tells no one. Like a tick, it leaves the note's version, last saved and history.
 */
export class UntickChecklistItem {
  readonly #notes: NoteRepository;
  readonly #checklist: ChecklistRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: NoteChanges;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly checklist: ChecklistRepository;
    readonly transactions: TransactionRunner;
    readonly changes: NoteChanges;
  }) {
    this.#notes = dependencies.notes;
    this.#checklist = dependencies.checklist;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
  }

  /** Throws `ChecklistItemNotFound` for an item of a note the member doesn't see. */
  execute(actor: Actor, itemId: string): ChecklistItem {
    const { note, item, changed } = this.#transactions.run(() => {
      const found = seenItem(this.#notes, this.#checklist, actor, itemId);
      const change = untick(found.item);
      if (change.changed) this.#checklist.update(change.item);
      return { ...change, note: found.note };
    });
    if (changed) this.#changes.checklistItemUnticked(note, item.id);
    return item;
  }
}
