import { changed, ownFolder, type FolderDetails, type FolderSummary } from "../domain/folder.ts";
import type { Clock } from "../ports/clock.ts";
import type { FolderRepository } from "../ports/folder-repository.ts";
import type { NoteChanges } from "../ports/note-changes.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** Renames and recolours one of the member's own folders. */
export class ChangeFolder {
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

  /** Throws `FolderNotFound` for a folder that isn't the member's, `InvalidFolder` for bad details. */
  execute(actor: Actor, folderId: string, details: FolderDetails): FolderSummary {
    const { folder, summary } = this.#transactions.run(() => {
      const found = ownFolder(this.#folders.find(actor.familyId, folderId), actor.memberId);
      const changedFolder = changed(found, details, this.#clock.now());
      this.#folders.update(changedFolder);
      const counted = this.#folders.findSummary(actor.familyId, actor.memberId, folderId);
      return { folder: changedFolder, summary: counted ?? { ...changedFolder, noteCount: 0 } };
    });
    this.#changes.folderSaved(folder);
    return summary;
  }
}
