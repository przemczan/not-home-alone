import {
  folderDeletedEvent,
  folderSavedEvent,
  NOTES_MODULE_KEY,
  notesEvents,
  type LiveEvent,
} from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { noteFoldersQueryKey, noteQueryKey, notesQueryKey } from "../../api/notes.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { NewNotePage } from "./new-note-page.tsx";
import { NotePage } from "./note-page.tsx";
import { NotesPage, validateNotesSearch } from "./notes-page.tsx";

type NoteEventDefinition = Exclude<
  (typeof notesEvents)[number],
  typeof folderSavedEvent | typeof folderDeletedEvent
>;

/**
 * The queries an event about a note makes out of date: the notes and the folders, whose titles,
 * previews, marks and counts show on the notes screen, and that note. The note's id is read through
 * the event's own schema, so a malformed event refetches the notes alone rather than a made-up key.
 */
function noteQueries(definition: NoteEventDefinition) {
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    return parsed.success
      ? [notesQueryKey, noteFoldersQueryKey, noteQueryKey(parsed.data.noteId)]
      : [notesQueryKey, noteFoldersQueryKey];
  };
}

/** A folder made, changed or deleted: the folders, and the notes, which a deleted one's leave. */
function folderQueries(): readonly QueryKey[] {
  return [noteFoldersQueryKey, notesQueryKey];
}

function isFolderEvent(
  definition: (typeof notesEvents)[number],
): definition is typeof folderSavedEvent | typeof folderDeletedEvent {
  return definition === folderSavedEvent || definition === folderDeletedEvent;
}

/** Private and shared notes: the notes at `/notes`, a new one at `/notes/new`, each at `/notes/<id>`. */
export const notesSurface: WebSurface = {
  key: NOTES_MODULE_KEY,
  navLabelKey: `${NOTES_MODULE_KEY}:name`,
  navIcon: "notebook-pen",
  routes: (parent) => {
    const notesRoute = createRoute({
      getParentRoute: () => parent,
      path: "/",
      validateSearch: validateNotesSearch,
      component: NotesRoute,
    });
    const newNoteRoute = createRoute({
      getParentRoute: () => parent,
      path: "new",
      component: NewNotePage,
    });
    const noteRoute = createRoute({
      getParentRoute: () => parent,
      path: "$noteId",
      component: NoteRoute,
    });
    // Their return types are given, so the routes' types don't depend on the components reading them.
    function NotesRoute(): ReactNode {
      return <NotesPage search={notesRoute.useSearch()} />;
    }
    function NoteRoute(): ReactNode {
      const { noteId } = noteRoute.useParams();
      // Keyed by the note, so a draft never carries over to another note.
      return <NotePage key={noteId} noteId={noteId} />;
    }
    return [notesRoute, newNoteRoute, noteRoute];
  },
  liveQueries: Object.fromEntries(
    notesEvents.map((definition) => [
      definition.type,
      isFolderEvent(definition) ? folderQueries : noteQueries(definition),
    ]),
  ),
};
