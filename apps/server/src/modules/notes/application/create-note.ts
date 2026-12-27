import { randomUUID } from "node:crypto";
import { newChecklist } from "../domain/checklist-item.ts";
import { unfiled, type FiledNote } from "../domain/filing.ts";
import { newNote, type NoteContent } from "../domain/note.ts";
import type { ChecklistRepository } from "../ports/checklist-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteContentChanges } from "../ports/note-content-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** A new note as a member writes it: its title, text and checklist items, in their order. */
export interface NewNote extends NoteContent {
  readonly checklist?: readonly { readonly text: string; readonly indent: number }[] | undefined;
}

/**
 * Makes a private note, owned by the member who made it, with its checklist items in the same
 * transaction, so its version 1 holds them.
 */
export class CreateNote {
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

  /** Throws `InvalidNote` for content the rules refuse, `InvalidChecklistItem` for a bad item. */
  execute(actor: Actor, details: NewNote): FiledNote {
    const at = this.#clock.now();
    const items = details.checklist ?? [];
    const note = newNote({
      id: randomUUID(),
      familyId: actor.familyId,
      ownerId: actor.memberId,
      content: { title: details.title, text: details.text },
      hasChecklist: items.length > 0,
      at,
    });
    const checklist = newChecklist({
      familyId: actor.familyId,
      noteId: note.id,
      items,
      newId: randomUUID,
      by: actor.memberId,
      at,
    });
    this.#transactions.run(() => {
      this.#notes.add(note);
      // Not `add`, which would record the note just added as changed too.
      this.#checklist.replaceChecklistItems(note.familyId, note.id, checklist);
      this.#contentChanges.contentChanged(note.familyId, note.id, actor.memberId, note.createdAt);
    });
    this.#changes.noteCreated(note);
    return { note, filing: unfiled };
  }
}
