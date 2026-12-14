import { archived, unarchived, type FiledNote } from "../domain/filing.ts";
import type { Actor } from "./actor.ts";
import { refile, type FilingDependencies } from "./refile.ts";

/** Archives (true), and so unpins, or unarchives (false) a note the member sees, for them only. */
export class ArchiveNote {
  readonly #dependencies: FilingDependencies;

  constructor(dependencies: FilingDependencies) {
    this.#dependencies = dependencies;
  }

  /** Throws `NoteNotFound` for a note the member doesn't see. */
  execute(actor: Actor, noteId: string, archive: boolean): FiledNote {
    return refile(this.#dependencies, actor, noteId, (filing, at) =>
      archive ? archived(filing, at) : unarchived(filing),
    );
  }
}
