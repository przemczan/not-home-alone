import {
  NO_FOLDER,
  notesRoutes,
  problemTypes,
  type Note as NoteBody,
  type NoteFolder as NoteFolderBody,
  type NoteSummary as NoteSummaryBody,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import type { Actor } from "../../application/actor.ts";
import type { ArchiveNote } from "../../application/archive-note.ts";
import type { ChangeFolder } from "../../application/change-folder.ts";
import type { CreateNote } from "../../application/create-note.ts";
import type { DeleteFolder } from "../../application/delete-folder.ts";
import type { DeleteNote } from "../../application/delete-note.ts";
import type { FileNote } from "../../application/file-note.ts";
import type { GetNote } from "../../application/get-note.ts";
import type { ListFolders } from "../../application/list-folders.ts";
import type { ListNotes } from "../../application/list-notes.ts";
import type { MakeFolder } from "../../application/make-folder.ts";
import type { MakeNotePrivate } from "../../application/make-note-private.ts";
import type { PinNote } from "../../application/pin-note.ts";
import type { RecolourNote } from "../../application/recolour-note.ts";
import type { SaveNote } from "../../application/save-note.ts";
import type { ShareNote } from "../../application/share-note.ts";
import type { Filing, FiledNote } from "../../domain/filing.ts";
import type { FolderSummary } from "../../domain/folder.ts";
import type { NoteSummary } from "../../domain/note.ts";
import type { NotesFilter } from "../../ports/note-repository.ts";
import { answeringProblems } from "./problems.ts";

export interface NotesServices {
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
}

/** The module's routes, each answered by its application service. */
export function notesRouteHandlers(services: NotesServices): ModuleRoute[] {
  return [...noteRoutes(services), ...filingRoutes(services), ...folderRoutes(services)];
}

function noteRoutes(services: NotesServices): ModuleRoute[] {
  return [
    moduleRoute(notesRoutes.listNotes, async ({ query }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          notes: services.listNotes
            .execute(actorOf(context), filterOf(query))
            .map(summaryBody),
        },
      })),
    ),
    moduleRoute(notesRoutes.createNote, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 201,
        body: noteBody(services.createNote.execute(actorOf(context), body)),
      })),
    ),
    moduleRoute(notesRoutes.getNote, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteBody(services.getNote.execute(actorOf(context), params.noteId)),
      })),
    ),
    moduleRoute(notesRoutes.saveNote, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteBody(services.saveNote.execute(actorOf(context), params.noteId, body)),
      })),
    ),
    moduleRoute(notesRoutes.shareNote, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteBody(services.shareNote.execute(actorOf(context), params.noteId)),
      })),
    ),
    moduleRoute(notesRoutes.makeNotePrivate, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteBody(services.makeNotePrivate.execute(actorOf(context), params.noteId)),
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
        body: noteBody(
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
        body: noteBody(services.fileNote.execute(actorOf(context), params.noteId, body.folderId)),
      })),
    ),
    moduleRoute(notesRoutes.pinNote, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteBody(services.pinNote.execute(actorOf(context), params.noteId, true)),
      })),
    ),
    moduleRoute(notesRoutes.unpinNote, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteBody(services.pinNote.execute(actorOf(context), params.noteId, false)),
      })),
    ),
    moduleRoute(notesRoutes.archiveNote, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteBody(services.archiveNote.execute(actorOf(context), params.noteId, true)),
      })),
    ),
    moduleRoute(notesRoutes.unarchiveNote, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: noteBody(services.archiveNote.execute(actorOf(context), params.noteId, false)),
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

function noteBody({ note, filing }: FiledNote): NoteBody {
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
  };
}

function summaryBody(summary: NoteSummary): NoteSummaryBody {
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
    preview: summary.preview,
  };
}

function folderBody(folder: FolderSummary): NoteFolderBody {
  return { id: folder.id, name: folder.name, colour: folder.colour, noteCount: folder.noteCount };
}
