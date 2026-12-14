import { NOTES_MODULE_KEY, notesEvents } from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { notesRouteHandlers } from "./adapters/http/notes-handlers.ts";
import { LiveNoteChanges } from "./adapters/live-updates/live-note-changes.ts";
import {
  deleteNotesData,
  deleteRemovedMembersNotes,
  SqliteNoteRepository,
} from "./adapters/sqlite/sqlite-note-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { CreateNote } from "./application/create-note.ts";
import { DeleteNote } from "./application/delete-note.ts";
import { GetNote } from "./application/get-note.ts";
import { ListNotes } from "./application/list-notes.ts";
import { MakeNotePrivate } from "./application/make-note-private.ts";
import { SaveNote } from "./application/save-note.ts";
import { ShareNote } from "./application/share-note.ts";

/** The composition root of notes: private and shared Markdown notes (docs/notes/spec.md). */
export function createNotesModule(platform: ModulePlatform): ModuleDefinition {
  const notes = new SqliteNoteRepository(platform.database.db);
  const transactions = new SqliteTransactionRunner(platform.database.sqlite);
  const changes = new LiveNoteChanges(platform.liveEvents);
  const changing = { notes, transactions, changes };
  const writing = { ...changing, clock: platform.clock };

  return {
    key: NOTES_MODULE_KEY,
    nameKey: "name",
    // docs/notes/spec.md, Who may do what: a Parent and a Child both start with edit.
    roleDefaults: { parent: "edit", child: "edit" },
    routes: notesRouteHandlers({
      listNotes: new ListNotes(notes),
      getNote: new GetNote(notes),
      createNote: new CreateNote(writing),
      saveNote: new SaveNote(writing),
      shareNote: new ShareNote(changing),
      makeNotePrivate: new MakeNotePrivate(changing),
      deleteNote: new DeleteNote(changing),
    }),
    eventTypes: notesEvents,
    // A removed member's private notes go; their shared notes stay under their name marked removed
    // (docs/modules/decisions/0012-removed-member-handler.md). Those rows keep pointing at the
    // member, so removal must keep the member's row (marked removed) rather than delete it.
    memberRemoved: ({ tx, familyId, memberId }) => {
      deleteRemovedMembersNotes(tx, familyId, memberId);
      return noFilesToRemove;
    },
    deleteData: ({ tx, familyId }) => {
      deleteNotesData(tx, familyId);
      return noFilesToRemove;
    },
  };
}
