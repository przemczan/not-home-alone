import { pinned, unpinned, type FiledNote } from "../domain/filing.ts";
import type { Actor } from "./actor.ts";
import { refile, type FilingDependencies } from "./refile.ts";

/** Pins (true) or unpins (false) a note the member sees, for them only. */
export class PinNote {
  readonly #dependencies: FilingDependencies;

  constructor(dependencies: FilingDependencies) {
    this.#dependencies = dependencies;
  }

  /** Throws `NoteNotFound` for a note the member doesn't see. */
  execute(actor: Actor, noteId: string, pin: boolean): FiledNote {
    return refile(this.#dependencies, actor, noteId, (filing, at) =>
      pin ? pinned(filing, at) : unpinned(filing),
    );
  }
}
