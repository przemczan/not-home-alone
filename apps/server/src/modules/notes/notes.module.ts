import { NOTES_MODULE_KEY, notesEvents } from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { noteAssistantActions } from "./adapters/assistant/note-actions.ts";
import { notesRouteHandlers } from "./adapters/http/notes-handlers.ts";
import { LiveNoteChanges } from "./adapters/live-updates/live-note-changes.ts";
import {
  deleteNotesData,
  deleteRemovedMembersNotes,
  SqliteNoteRepository,
} from "./adapters/sqlite/sqlite-note-repository.ts";
import { SqliteChecklistRepository } from "./adapters/sqlite/sqlite-checklist-repository.ts";
import { SqliteFilingRepository } from "./adapters/sqlite/sqlite-filing-repository.ts";
import { SqliteFolderRepository } from "./adapters/sqlite/sqlite-folder-repository.ts";
import { SqliteNoteVersionRepository } from "./adapters/sqlite/sqlite-note-version-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { AddChecklistItem } from "./application/add-checklist-item.ts";
import { ArchiveNote } from "./application/archive-note.ts";
import { ChangeChecklistItem } from "./application/change-checklist-item.ts";
import { ChangeFolder } from "./application/change-folder.ts";
import { CreateNote } from "./application/create-note.ts";
import { DeleteChecklistItem } from "./application/delete-checklist-item.ts";
import { DeleteFolder } from "./application/delete-folder.ts";
import { DeleteNote } from "./application/delete-note.ts";
import { FileNote } from "./application/file-note.ts";
import { GetNote } from "./application/get-note.ts";
import { GetNoteVersion } from "./application/get-note-version.ts";
import { ListChecklistItems } from "./application/list-checklist-items.ts";
import { ListFolders } from "./application/list-folders.ts";
import { ListNoteVersions } from "./application/list-note-versions.ts";
import { ListNotes } from "./application/list-notes.ts";
import { MakeFolder } from "./application/make-folder.ts";
import { MakeNotePrivate } from "./application/make-note-private.ts";
import { MoveChecklistItem } from "./application/move-checklist-item.ts";
import { NotesLinkTarget } from "./application/notes-link-target.ts";
import { NotesSearch } from "./application/notes-search.ts";
import { PinNote } from "./application/pin-note.ts";
import { RecolourNote } from "./application/recolour-note.ts";
import { RecordVersion } from "./application/record-version.ts";
import { RestoreNoteVersion } from "./application/restore-version.ts";
import { SaveNote } from "./application/save-note.ts";
import { ShareNote } from "./application/share-note.ts";
import { TickChecklistItem } from "./application/tick-checklist-item.ts";
import { UntickChecklistItem } from "./application/untick-checklist-item.ts";

/**
 * The composition root of notes: private and shared Markdown notes, with each member's own folders,
 * pins and archive (docs/notes/spec.md).
 */
export function createNotesModule(platform: ModulePlatform): ModuleDefinition {
  const madeThrough = platform.madeThrough.of(NOTES_MODULE_KEY);
  const notes = new SqliteNoteRepository(platform.database.db, madeThrough);
  const folders = new SqliteFolderRepository(platform.database.db);
  const filings = new SqliteFilingRepository(platform.database.db);
  const checklist = new SqliteChecklistRepository(platform.database.db, madeThrough);
  const versions = new SqliteNoteVersionRepository(platform.database.db);
  const transactions = new SqliteTransactionRunner(platform.database.sqlite);
  const changes = new LiveNoteChanges(platform.liveEvents);
  const contentChanges = new RecordVersion({ notes, checklist, versions });
  const changing = {
    notes,
    folders,
    filings,
    checklist,
    versions,
    transactions,
    changes,
    contentChanges,
  };
  const writing = { ...changing, clock: platform.clock };
  const getNote = new GetNote({ notes, filings });
  const createNote = new CreateNote(writing);
  const saveNote = new SaveNote(writing);
  const listFolders = new ListFolders(folders);
  const listChecklistItems = new ListChecklistItems({ notes, checklist });
  const addChecklistItem = new AddChecklistItem(writing);

  return {
    key: NOTES_MODULE_KEY,
    nameKey: "name",
    // docs/notes/spec.md, Who may do what: a Parent and a Child both start with edit.
    roleDefaults: { parent: "edit", child: "edit" },
    routes: notesRouteHandlers({
      madeThrough,
      listNotes: new ListNotes({ notes, folders }),
      getNote,
      createNote,
      saveNote,
      shareNote: new ShareNote(changing),
      makeNotePrivate: new MakeNotePrivate(changing),
      deleteNote: new DeleteNote(changing),
      recolourNote: new RecolourNote(changing),
      fileNote: new FileNote(writing),
      pinNote: new PinNote(writing),
      archiveNote: new ArchiveNote(writing),
      listFolders,
      makeFolder: new MakeFolder(writing),
      changeFolder: new ChangeFolder(writing),
      deleteFolder: new DeleteFolder(writing),
      listChecklistItems,
      addChecklistItem,
      changeChecklistItem: new ChangeChecklistItem(writing),
      tickChecklistItem: new TickChecklistItem(writing),
      untickChecklistItem: new UntickChecklistItem(changing),
      moveChecklistItem: new MoveChecklistItem(writing),
      deleteChecklistItem: new DeleteChecklistItem(writing),
      listNoteVersions: new ListNoteVersions({ notes, versions }),
      getNoteVersion: new GetNoteVersion({ notes, versions }),
      restoreNoteVersion: new RestoreNoteVersion(writing),
    }),
    eventTypes: notesEvents,
    linkTarget: new NotesLinkTarget(notes),
    search: new NotesSearch(notes, checklist, madeThrough),
    assistant: noteAssistantActions({
      getNote,
      createNote,
      saveNote,
      addChecklistItem,
      listChecklistItems,
      listFolders,
      madeThrough,
    }),
    // A removed member's private notes, with their checklists, versions, folders and filing go,
    // with other members' filing of their private notes; their shared notes, every checklist item
    // and version on them included, stay under their name marked removed
    // (docs/modules/decisions/0012-removed-member-handler.md). Those rows keep pointing at the
    // member, so removal must keep the member's row (marked removed) rather than delete it.
    memberRemoved: ({ tx, familyId, memberId }) => {
      madeThrough.removed(deleteRemovedMembersNotes(tx, familyId, memberId));
      return noFilesToRemove;
    },
    deleteData: ({ tx, familyId }) => {
      deleteNotesData(tx, familyId);
      return noFilesToRemove;
    },
  };
}
