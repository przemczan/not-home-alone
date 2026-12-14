import { randomUUID } from "node:crypto";
import { newFolder, type FolderDetails, type FolderSummary } from "../domain/folder.ts";
import type { Clock } from "../ports/clock.ts";
import type { FolderRepository } from "../ports/folder-repository.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** Makes a folder of the member's own, with view (docs/notes/decisions/0005-edit-and-delete.md). */
export class MakeFolder {
  readonly #folders: FolderRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: NoteChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly folders: FolderRepository;
    readonly transactions: TransactionRunner;
    readonly changes: NoteChanges;
    readonly clock: Clock;
  }) {
    this.#folders = dependencies.folders;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /** Throws `InvalidFolder` for a name or colour the rules refuse. */
  execute(actor: Actor, details: FolderDetails): FolderSummary {
    const folder = newFolder({
      id: randomUUID(),
      familyId: actor.familyId,
      memberId: actor.memberId,
      details,
      at: this.#clock.now(),
    });
    this.#transactions.run(() => this.#folders.add(folder));
    this.#changes.folderSaved(folder);
    return { ...folder, noteCount: 0 };
  }
}
