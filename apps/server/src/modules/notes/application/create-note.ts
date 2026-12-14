import { randomUUID } from "node:crypto";
import { unfiled, type FiledNote } from "../domain/filing.ts";
import { newNote, type NoteContent } from "../domain/note.ts";
import type { Clock } from "../ports/clock.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { NoteContentChanges } from "../ports/note-content-changes.ts";
import type { NoteRepository } from "../ports/note-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** Makes a private note, owned by the member who made it. */
export class CreateNote {
  readonly #notes: NoteRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: NoteChanges;
  readonly #contentChanges: NoteContentChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly transactions: TransactionRunner;
    readonly changes: NoteChanges;
    readonly contentChanges: NoteContentChanges;
    readonly clock: Clock;
  }) {
    this.#notes = dependencies.notes;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#contentChanges = dependencies.contentChanges;
    this.#clock = dependencies.clock;
  }

  /** Throws `InvalidNote` for content the rules refuse. */
  execute(actor: Actor, content: NoteContent): FiledNote {
    const note = newNote({
      id: randomUUID(),
      familyId: actor.familyId,
      ownerId: actor.memberId,
      content,
      at: this.#clock.now(),
    });
    this.#transactions.run(() => {
      this.#notes.add(note);
      this.#contentChanges.contentChanged(note.familyId, note.id, actor.memberId, note.createdAt);
    });
    this.#changes.noteCreated(note);
    return { note, filing: unfiled };
  }
}
