import { ownFolder } from "../domain/folder.ts";
import type { Clock } from "../ports/clock.ts";
import type { FilingRepository } from "../ports/filing-repository.ts";
import type { FolderRepository } from "../ports/folder-repository.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/**
 * Deletes one of the member's own folders. Its notes move to No folder, never deleted, as they may
 * be other members' notes.
 */
export class DeleteFolder {
  readonly #folders: FolderRepository;
  readonly #filings: FilingRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: NoteChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly folders: FolderRepository;
    readonly filings: FilingRepository;
    readonly transactions: TransactionRunner;
    readonly changes: NoteChanges;
    readonly clock: Clock;
  }) {
    this.#folders = dependencies.folders;
    this.#filings = dependencies.filings;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /** Throws `FolderNotFound` for a folder that isn't the member's. */
  execute(actor: Actor, folderId: string): void {
    const deleted = this.#transactions.run(() => {
      const found = ownFolder(this.#folders.find(actor.familyId, folderId), actor.memberId);
      this.#filings.moveOutOfFolder(actor.familyId, actor.memberId, folderId, this.#clock.now());
      this.#folders.delete(actor.familyId, folderId);
      return found;
    });
    this.#changes.folderDeleted(deleted);
  }
}
