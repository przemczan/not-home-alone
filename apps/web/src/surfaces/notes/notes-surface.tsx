import { NOTES_MODULE_KEY, notesEvents, type LiveEvent } from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { noteQueryKey, notesQueryKey } from "../../api/notes.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { NewNotePage } from "./new-note-page.tsx";
import { NotePage } from "./note-page.tsx";
import { NotesPage } from "./notes-page.tsx";

/**
 * The queries an event of the module makes out of date, each event naming the note it touched:
 * the notes, whose titles, previews and marks show on the notes screen, and that note. The note's
 * id is read through the event's own schema, so a malformed event refetches the notes alone rather
 * than a made-up key.
 */
function noteQueries(definition: (typeof notesEvents)[number]) {
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    return parsed.success ? [notesQueryKey, noteQueryKey(parsed.data.noteId)] : [notesQueryKey];
  };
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
      component: NotesPage,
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
    // Its return type is given, so the route's type doesn't depend on the component reading it.
    function NoteRoute(): ReactNode {
      const { noteId } = noteRoute.useParams();
      // Keyed by the note, so a draft never carries over to another note.
      return <NotePage key={noteId} noteId={noteId} />;
    }
    return [notesRoute, newNoteRoute, noteRoute];
  },
  liveQueries: Object.fromEntries(
    notesEvents.map((definition) => [definition.type, noteQueries(definition)]),
  ),
};
