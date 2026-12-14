import type { FolderSummary } from "../domain/folder.ts";
import type { FolderRepository } from "../ports/folder-repository.ts";
import type { Actor } from "./actor.ts";

/** The member's own folders by name, each with its count of notes; no other member's. */
export class ListFolders {
  readonly #folders: FolderRepository;

  constructor(folders: FolderRepository) {
    this.#folders = folders;
  }

  execute(actor: Actor): FolderSummary[] {
    return this.#folders.listOf(actor.familyId, actor.memberId);
  }
}
