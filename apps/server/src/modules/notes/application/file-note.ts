import { filedIn, type FiledNote } from "../domain/filing.ts";
import { ownFolder } from "../domain/folder.ts";
import type { FolderRepository } from "../ports/folder-repository.ts";
import type { Actor } from "./actor.ts";
import { refile, type FilingDependencies } from "./refile.ts";

/** Files a note the member sees in one of their own folders, or in No folder, for them only. */
export class FileNote {
  readonly #dependencies: FilingDependencies;
  readonly #folders: FolderRepository;

  constructor(dependencies: FilingDependencies & { readonly folders: FolderRepository }) {
    this.#dependencies = dependencies;
    this.#folders = dependencies.folders;
  }

  /**
   * Throws `NoteNotFound` for a note the member doesn't see, `FolderNotFound` for a folder that
   * isn't theirs.
   */
  execute(actor: Actor, noteId: string, folderId: string | null): FiledNote {
    return refile(this.#dependencies, actor, noteId, (filing) => {
      if (folderId !== null) {
        ownFolder(this.#folders.find(actor.familyId, folderId), actor.memberId);
      }
      return filedIn(filing, folderId);
    });
  }
}
