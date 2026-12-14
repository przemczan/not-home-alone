import { randomUUID } from "node:crypto";
import { insertAfter, newChecklistItem, type ChecklistItem } from "../domain/checklist-item.ts";
import { seenBy } from "../domain/note.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteContentChanges } from "../ports/note-content-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** A new item, as a member writes it, and where it goes. */
export interface NewChecklistItem {
  readonly text: string;
  readonly indent: number;
  /** The item it goes after: null for first, left out for last. */
  readonly afterItemId?: string | null | undefined;
}

/**
 * Adds an item to the checklist of a note the member sees, with edit. The item saves on its own:
 * the note's version and last saved stay.
 */
export class AddChecklistItem {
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
   * Throws `NoteNotFound` for a note the member doesn't see, `InvalidChecklistItem` for bad text
   * or indent, a full checklist or an item to go after that isn't on it.
   */
  execute(actor: Actor, noteId: string, details: NewChecklistItem): ChecklistItem {
    const { note, item } = this.#transactions.run(() => {
      const found = seenBy(this.#notes.find(actor.familyId, noteId), actor);
      const now = this.#clock.now();
      const made = newChecklistItem({
        id: randomUUID(),
        familyId: actor.familyId,
        noteId,
        text: details.text,
        indent: details.indent,
        by: actor.memberId,
        at: now,
      });
      const { items, added } = insertAfter(
        this.#checklist.listOf(actor.familyId, noteId),
        made,
        details.afterItemId,
      );
      this.#checklist.add(added);
      this.#checklist.renumber(items.filter((each) => each.id !== added.id));
      this.#contentChanges.contentChanged(actor.familyId, noteId, actor.memberId, now);
      return { note: found, item: added };
    });
    this.#changes.checklistItemAdded(note, item.id);
    return item;
  }
}
