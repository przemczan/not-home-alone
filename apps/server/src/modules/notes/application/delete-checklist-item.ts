import { withoutItem } from "../domain/checklist-item.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteContentChanges } from "../ports/note-content-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { seenItem } from "./seen-item.ts";

/**
 * Deletes an item from its checklist, with edit, numbering the items left 0 to n-1; the note's
 * version and last saved stay.
 */
export class DeleteChecklistItem {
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

  /** Throws `ChecklistItemNotFound` for an item of a note the member doesn't see. */
  execute(actor: Actor, itemId: string): void {
    const note = this.#transactions.run(() => {
      const { note: found } = seenItem(this.#notes, this.#checklist, actor, itemId);
      const left = withoutItem(this.#checklist.listOf(actor.familyId, found.id), itemId);
      this.#checklist.delete(actor.familyId, itemId);
      this.#checklist.renumber(left);
      this.#contentChanges.contentChanged(
        actor.familyId,
        found.id,
        actor.memberId,
        this.#clock.now(),
      );
      return found;
    });
    this.#changes.checklistItemDeleted(note, itemId);
  }
}
