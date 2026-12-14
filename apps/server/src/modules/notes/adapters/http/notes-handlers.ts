import {
  notesRoutes,
  problemTypes,
  type Note as NoteBody,
  type NoteSummary as NoteSummaryBody,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import type { Actor } from "../../application/actor.ts";
import type { CreateNote } from "../../application/create-note.ts";
import type { DeleteNote } from "../../application/delete-note.ts";
import type { GetNote } from "../../application/get-note.ts";
import type { ListNotes } from "../../application/list-notes.ts";
import type { MakeNotePrivate } from "../../application/make-note-private.ts";
import type { SaveNote } from "../../application/save-note.ts";
import type { ShareNote } from "../../application/share-note.ts";
import type { Note, NoteSummary } from "../../domain/note.ts";
import { answeringProblems } from "./problems.ts";

export interface NotesServices {
  readonly listNotes: ListNotes;
  readonly getNote: GetNote;
  readonly createNote: CreateNote;
  readonly saveNote: SaveNote;
  readonly shareNote: ShareNote;
  readonly makeNotePrivate: MakeNotePrivate;
  readonly deleteNote: DeleteNote;
}

/** The module's seven routes, each answered by its application service. */
export function notesRouteHandlers(services: NotesServices): ModuleRoute[] {
  return [
    moduleRoute(notesRoutes.listNotes, async (_input, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { notes: services.listNotes.execute(actorOf(context)).map(summaryBody) },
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

function noteBody(note: Note): NoteBody {
  return {
    id: note.id,
    ownerId: note.ownerId,
    title: note.title,
    text: note.text,
    shared: note.shared,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
    updatedBy: note.updatedBy,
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
    preview: summary.preview,
  };
}
