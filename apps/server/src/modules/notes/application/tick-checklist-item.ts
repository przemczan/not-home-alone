import { tick, type ChecklistItem } from "../domain/checklist-item.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { seenItem } from "./seen-item.ts";

/**
 * Ticks a checklist item by the member, with edit. Ticking a ticked item changes nothing and
 * tells no one, so a second tick keeps the first. A tick isn't a change of the note's content:
 * its version, last saved and history stay (docs/notes/spec.md, Version history).
 */
export class TickChecklistItem {
  readonly #notes: NoteRepository;
  readonly #checklist: ChecklistRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: NoteChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly checklist: ChecklistRepository;
    readonly transactions: TransactionRunner;
    readonly changes: NoteChanges;
    readonly clock: Clock;
  }) {
    this.#notes = dependencies.notes;
    this.#checklist = dependencies.checklist;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /** Throws `ChecklistItemNotFound` for an item of a note the member doesn't see. */
  execute(actor: Actor, itemId: string): ChecklistItem {
    const { note, item, changed } = this.#transactions.run(() => {
      const found = seenItem(this.#notes, this.#checklist, actor, itemId);
      const change = tick(found.item, actor.memberId, this.#clock.now());
      if (change.changed) this.#checklist.update(change.item);
      return { ...change, note: found.note };
    });
    if (changed) this.#changes.checklistItemTicked(note, item.id);
    return item;
  }
}
