import {
  NO_FOLDER,
  notesRoutes,
  problemTypes,
  type ChecklistItem as ChecklistItemBody,
  type Note as NoteBody,
  type NoteFolder as NoteFolderBody,
  type NoteSummary as NoteSummaryBody,
  type NoteVersionDetails as NoteVersionDetailsBody,
  type NoteVersionEntry as NoteVersionEntryBody,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import {
  moduleRoute,
  type ItemMadeThrough,
  type ItemsMadeThrough,
  type ModuleRoute,
} from "../../../../platform/modules/index.ts";
import type { Actor } from "../../application/actor.ts";
import type { AddChecklistItem } from "../../application/add-checklist-item.ts";
import type { ArchiveNote } from "../../application/archive-note.ts";
import type { ChangeChecklistItem } from "../../application/change-checklist-item.ts";
import type { ChangeFolder } from "../../application/change-folder.ts";
import type { CreateNote } from "../../application/create-note.ts";
import type { DeleteChecklistItem } from "../../application/delete-checklist-item.ts";
import type { DeleteFolder } from "../../application/delete-folder.ts";
import type { DeleteNote } from "../../application/delete-note.ts";
import type { FileNote } from "../../application/file-note.ts";
import type { GetNote } from "../../application/get-note.ts";
import type { GetNoteVersion } from "../../application/get-note-version.ts";
import type { ListChecklistItems } from "../../application/list-checklist-items.ts";
import type { ListFolders } from "../../application/list-folders.ts";
import type { ListNoteVersions } from "../../application/list-note-versions.ts";
import type { ListNotes } from "../../application/list-notes.ts";
import type { MakeFolder } from "../../application/make-folder.ts";
import type { MakeNotePrivate } from "../../application/make-note-private.ts";
import type { MoveChecklistItem } from "../../application/move-checklist-item.ts";
import type { PinNote } from "../../application/pin-note.ts";
import type { RecolourNote } from "../../application/recolour-note.ts";
import type { RestoreNoteVersion } from "../../application/restore-version.ts";
import type { SaveNote } from "../../application/save-note.ts";
import type { ShareNote } from "../../application/share-note.ts";
import type { TickChecklistItem } from "../../application/tick-checklist-item.ts";
import type { UntickChecklistItem } from "../../application/untick-checklist-item.ts";
import type { ChecklistItem } from "../../domain/checklist-item.ts";
import type { Filing, FiledNote } from "../../domain/filing.ts";
import type { FolderSummary } from "../../domain/folder.ts";
import type { NoteSummary } from "../../domain/note.ts";
import type { NoteVersion, NoteVersionEntry } from "../../domain/note-version.ts";
import type { NotesFilter } from "../../ports/note-repository.ts";
import { answeringProblems } from "./problems.ts";

export interface NotesServices {
  readonly madeThrough: ItemsMadeThrough;
  readonly listNotes: ListNotes;
  readonly getNote: GetNote;
  readonly createNote: CreateNote;
  readonly saveNote: SaveNote;
  readonly shareNote: ShareNote;
  readonly makeNotePrivate: MakeNotePrivate;
  readonly deleteNote: DeleteNote;
  readonly recolourNote: RecolourNote;
  readonly fileNote: FileNote;
  readonly pinNote: PinNote;
  readonly archiveNote: ArchiveNote;
  readonly listFolders: ListFolders;
  readonly makeFolder: MakeFolder;
  readonly changeFolder: ChangeFolder;
  readonly deleteFolder: DeleteFolder;
  readonly listChecklistItems: ListChecklistItems;
  readonly addChecklistItem: AddChecklistItem;
  readonly changeChecklistItem: ChangeChecklistItem;
  readonly tickChecklistItem: TickChecklistItem;
  readonly untickChecklistItem: UntickChecklistItem;
  readonly moveChecklistItem: MoveChecklistItem;
  readonly deleteChecklistItem: DeleteChecklistItem;
  readonly listNoteVersions: ListNoteVersions;
  readonly getNoteVersion: GetNoteVersion;
  readonly restoreNoteVersion: RestoreNoteVersion;
}

/** The module's routes, each answered by its application service. */
export function notesRouteHandlers(services: NotesServices): ModuleRoute[] {
  return [
    ...noteRoutes(services),
    ...filingRoutes(services),
    ...folderRoutes(services),
    ...checklistRoutes(services),
    ...versionRoutes(services),
  ];
}

function noteRoutes(services: NotesServices): ModuleRoute[] {
  return [
    moduleRoute(notesRoutes.listNotes, async ({ query }, context) =>
      answeringProblems(() => {
        const notes = services.listNotes.execute(actorOf(context), filterOf(query));
        const madeThrough = services.madeThrough.of(notes.map((note) => note.id));
        return {
          status: 200,
          body: { notes: notes.map((note) => summaryBody(note, madeThrough.get(note.id))) },
        };
      }),
    ),
    moduleRoute(notesRoutes.createNote, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: noteAnswer(services, services.createNote.execute(actorOf(context), body)),
      })),
    ),
    moduleRoute(notesRoutes.getNote, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteAnswer(services, services.getNote.execute(actorOf(context), params.noteId)),
      })),
    ),
    moduleRoute(notesRoutes.saveNote, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteAnswer(
          services,
          services.saveNote.execute(
            actorOf(context),
            params.noteId,
            { title: body.title, text: body.text },
            body.baseVersion,
          ),
        ),
      })),
    ),
    moduleRoute(notesRoutes.shareNote, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteAnswer(services, services.shareNote.execute(actorOf(context), params.noteId)),
      })),
    ),
    moduleRoute(notesRoutes.makeNotePrivate, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteAnswer(
          services,
          services.makeNotePrivate.execute(actorOf(context), params.noteId),
        ),
      })),
    ),
    moduleRoute(notesRoutes.deleteNote, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteNote.execute(actorOf(context), params.noteId);
        return { status: 204 };
      }),
    ),
    moduleRoute(notesRoutes.recolourNote, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteAnswer(
          services,
          services.recolourNote.execute(actorOf(context), params.noteId, body.colour),
        ),
      })),
    ),
  ];
}

function filingRoutes(services: NotesServices): ModuleRoute[] {
  return [
    moduleRoute(notesRoutes.fileNote, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteAnswer(
          services,
          services.fileNote.execute(actorOf(context), params.noteId, body.folderId),
        ),
      })),
    ),
    moduleRoute(notesRoutes.pinNote, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteAnswer(services, services.pinNote.execute(actorOf(context), params.noteId, true)),
      })),
    ),
    moduleRoute(notesRoutes.unpinNote, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteAnswer(
          services,
          services.pinNote.execute(actorOf(context), params.noteId, false),
        ),
      })),
    ),
    moduleRoute(notesRoutes.archiveNote, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteAnswer(
          services,
          services.archiveNote.execute(actorOf(context), params.noteId, true),
        ),
      })),
    ),
    moduleRoute(notesRoutes.unarchiveNote, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteAnswer(
          services,
          services.archiveNote.execute(actorOf(context), params.noteId, false),
        ),
      })),
    ),
  ];
}

function folderRoutes(services: NotesServices): ModuleRoute[] {
  return [
    moduleRoute(notesRoutes.listNoteFolders, async (_input, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { folders: services.listFolders.execute(actorOf(context)).map(folderBody) },
      })),
    ),
    moduleRoute(notesRoutes.makeNoteFolder, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: folderBody(services.makeFolder.execute(actorOf(context), body)),
      })),
    ),
    moduleRoute(notesRoutes.changeNoteFolder, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: folderBody(services.changeFolder.execute(actorOf(context), params.folderId, body)),
      })),
    ),
    moduleRoute(notesRoutes.deleteNoteFolder, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteFolder.execute(actorOf(context), params.folderId);
        return { status: 204 };
      }),
    ),
  ];
}

function checklistRoutes(services: NotesServices): ModuleRoute[] {
  return [
    moduleRoute(notesRoutes.listChecklistItems, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          items: services.listChecklistItems
            .execute(actorOf(context), params.noteId)
            .map(checklistItemBody),
        },
      })),
    ),
    moduleRoute(notesRoutes.addChecklistItem, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: checklistItemBody(
          services.addChecklistItem.execute(actorOf(context), params.noteId, body),
        ),
      })),
    ),
    moduleRoute(notesRoutes.changeChecklistItem, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: checklistItemBody(
          services.changeChecklistItem.execute(actorOf(context), params.itemId, body),
        ),
      })),
    ),
    moduleRoute(notesRoutes.tickChecklistItem, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: checklistItemBody(
          services.tickChecklistItem.execute(actorOf(context), params.itemId),
        ),
      })),
    ),
    moduleRoute(notesRoutes.untickChecklistItem, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: checklistItemBody(
          services.untickChecklistItem.execute(actorOf(context), params.itemId),
        ),
      })),
    ),
    moduleRoute(notesRoutes.moveChecklistItem, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: checklistItemBody(
          services.moveChecklistItem.execute(actorOf(context), params.itemId, body.afterItemId),
        ),
      })),
    ),
    moduleRoute(notesRoutes.deleteChecklistItem, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteChecklistItem.execute(actorOf(context), params.itemId);
        return { status: 204 };
      }),
    ),
  ];
}

function versionRoutes(services: NotesServices): ModuleRoute[] {
  return [
    moduleRoute(notesRoutes.listNoteVersions, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          versions: services.listNoteVersions
            .execute(actorOf(context), params.noteId)
            .map(versionEntryBody),
        },
      })),
    ),
    moduleRoute(notesRoutes.getNoteVersion, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: versionBody(
          services.getNoteVersion.execute(actorOf(context), params.noteId, params.versionId),
        ),
      })),
    ),
    moduleRoute(notesRoutes.restoreNoteVersion, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteAnswer(
          services,
          services.restoreNoteVersion.execute(actorOf(context), params.noteId, params.versionId),
        ),
      })),
    ),
  ];
}

/**
 * The signed-in member a module route answers. The module guard refuses a signed-out caller before
 * any handler runs; the check stays so a mistake there fails closed.
 */
function actorOf(context: RequestContext): Actor {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId, role, isAdmin } = context.caller;
  return { familyId, memberId, role, isAdmin };
}

function filterOf(query: {
  readonly folder?: string | undefined;
  readonly archived: boolean;
}): NotesFilter {
  const { folder, archived } = query;
  if (folder === undefined) return { folder: "all", archived };
  if (folder === NO_FOLDER) return { folder: "none", archived };
  return { folder: { folderId: folder }, archived };
}

function filingBody(filing: Filing): Pick<NoteBody, "folderId" | "pinned" | "archived"> {
  return {
    folderId: filing.folderId,
    pinned: filing.pinnedAt !== null,
    archived: filing.archivedAt !== null,
  };
}

function noteAnswer(services: NotesServices, filed: FiledNote): NoteBody {
  const { id } = filed.note;
  return noteBody(filed, services.madeThrough.of([id]).get(id));
}

function noteBody({ note, filing }: FiledNote, madeThrough?: ItemMadeThrough): NoteBody {
  return {
    id: note.id,
    ownerId: note.ownerId,
    title: note.title,
    text: note.text,
    shared: note.shared,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
    updatedBy: note.updatedBy,
    colour: note.colour,
    ...filingBody(filing),
    version: note.version,
    ...madeThrough,
  };
}

function summaryBody(summary: NoteSummary, madeThrough?: ItemMadeThrough): NoteSummaryBody {
  return {
    id: summary.id,
    ownerId: summary.ownerId,
    title: summary.title,
    shared: summary.shared,
    createdAt: summary.createdAt.toISOString(),
    updatedAt: summary.updatedAt.toISOString(),
    updatedBy: summary.updatedBy,
    colour: summary.colour,
    ...filingBody(summary.filing),
    version: summary.version,
    preview: summary.preview,
    checklistCount: summary.checklistCount,
    checklistTickedCount: summary.checklistTickedCount,
    ...madeThrough,
  };
}

function checklistItemBody(item: ChecklistItem): ChecklistItemBody {
  return {
    id: item.id,
    noteId: item.noteId,
    text: item.text,
    indent: item.indent,
    position: item.position,
    tickedBy: item.ticked?.by ?? null,
    tickedAt: item.ticked?.at.toISOString() ?? null,
    addedBy: item.addedBy,
    addedAt: item.addedAt.toISOString(),
    updatedBy: item.updatedBy,
    updatedAt: item.updatedAt.toISOString(),
  };
}

function folderBody(folder: FolderSummary): NoteFolderBody {
  return { id: folder.id, name: folder.name, colour: folder.colour, noteCount: folder.noteCount };
}

function versionEntryBody(version: NoteVersionEntry): NoteVersionEntryBody {
  return {
    id: version.id,
    number: version.number,
    kind: version.kind,
    restoredFromNumber: version.restoredFromNumber,
    savedBy: version.savedBy,
    savedAt: version.savedAt.toISOString(),
    title: version.title,
  };
}

function versionBody(version: NoteVersion): NoteVersionDetailsBody {
  return {
    ...versionEntryBody(version),
    text: version.text,
    checklistItems: version.checklistItems.map((item) => ({
      id: item.id,
      text: item.text,
      indent: item.indent,
      position: item.position,
      ticked: item.ticked,
    })),
  };
}
