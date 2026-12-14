import { ownFolder } from "../domain/folder.ts";
import type { NoteSummary } from "../domain/note.ts";
import type { FolderRepository } from "../ports/folder-repository.ts";
import type { NoteRepository, NotesFilter } from "../ports/note-repository.ts";
import type { Actor } from "./actor.ts";

/**
 * The member's own notes and the family's shared ones, with the member's filing, filtered by it:
 * pinned first, then last updated first.
 */
export class ListNotes {
  readonly #notes: NoteRepository;
  readonly #folders: FolderRepository;

  constructor(dependencies: {
    readonly notes: NoteRepository;
    readonly folders: FolderRepository;
  }) {
    this.#notes = dependencies.notes;
    this.#folders = dependencies.folders;
  }

  /** Throws `FolderNotFound` for a folder filter that isn't one of the member's own folders. */
  execute(actor: Actor, filter: NotesFilter): NoteSummary[] {
    if (typeof filter.folder === "object") {
      ownFolder(this.#folders.find(actor.familyId, filter.folder.folderId), actor.memberId);
    }
    return this.#notes.listSeenBy(actor.familyId, actor.memberId, filter);
  }
}
