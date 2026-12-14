import {
  changedItem,
  type ChecklistItem,
  type ChecklistItemChanges,
} from "../domain/checklist-item.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteContentChanges } from "../ports/note-content-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { seenItem } from "./seen-item.ts";

/**
 * Changes a checklist item's text, indent or both, with edit; the note's version and last saved
 * stay. A change that leaves both as they were changes nothing and tells no one.
 */
export class ChangeChecklistItem {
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
   * `InvalidChecklistItem` for bad text or indent.
   */
  execute(actor: Actor, itemId: string, changes: ChecklistItemChanges): ChecklistItem {
    const { note, item, changed } = this.#transactions.run(() => {
      const found = seenItem(this.#notes, this.#checklist, actor, itemId);
      const now = this.#clock.now();
      const change = changedItem(found.item, changes, actor.memberId, now);
      if (change.changed) {
        this.#checklist.update(change.item);
        this.#contentChanges.contentChanged(actor.familyId, found.note.id, actor.memberId, now);
      }
      return { ...change, note: found.note };
    });
    if (changed) this.#changes.checklistItemChanged(note, item.id);
    return item;
  }
}
