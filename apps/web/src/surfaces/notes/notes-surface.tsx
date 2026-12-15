import {
  checklistItemAddedEvent,
  checklistItemChangedEvent,
  checklistItemDeletedEvent,
  checklistItemMovedEvent,
  checklistItemTickedEvent,
  checklistItemUntickedEvent,
  folderDeletedEvent,
  folderSavedEvent,
  NOTES_MODULE_KEY,
  noteSavedEvent,
  notesEvents,
  type LiveEvent,
} from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  checklistQueryKey,
  noteFoldersQueryKey,
  noteQueryKey,
  notesQueryKey,
  noteVersionsQueryKey,
} from "../../api/notes.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { NewNotePage, validateNewNoteSearch } from "./new-note-page.tsx";
import { NoteHistoryPage } from "./note-history.tsx";
import { NotePage } from "./note-page.tsx";
import { NotesPage, validateNotesSearch } from "./notes-page.tsx";

type NoteEventDefinition = Exclude<
  (typeof notesEvents)[number],
  typeof folderSavedEvent | typeof folderDeletedEvent
>;

type ChecklistEventDefinition = (typeof checklistEvents)[number];

const checklistEvents = [
  checklistItemAddedEvent,
  checklistItemChangedEvent,
  checklistItemTickedEvent,
  checklistItemUntickedEvent,
  checklistItemMovedEvent,
  checklistItemDeletedEvent,
] as const;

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

/**
 * A save of a note's title and text, or a restore of one of its versions: the notes, the folders
 * and the note's history, which the save added to. The open note refetches itself, and only while
 * the member has no changes not saved (note-page.tsx).
 */
function noteSavedQueries(event: LiveEvent): readonly QueryKey[] {
  const parsed = noteSavedEvent.schema.safeParse(event);
  // A restored version brings its checklist back too, and note-saved is the only event it sends.
  return parsed.success
    ? [
        notesQueryKey,
        noteFoldersQueryKey,
        checklistQueryKey(parsed.data.noteId),
        noteVersionsQueryKey(parsed.data.noteId),
      ]
    : [notesQueryKey, noteFoldersQueryKey];
}

/**
 * A change to a checklist item: that checklist, the notes, whose cards count its items, and the
 * note's history, whose newest version holds the checklist; never the note, so a change to an item
 * doesn't refetch the text being edited.
 */
function checklistQueries(definition: ChecklistEventDefinition) {
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    return parsed.success
      ? [
          notesQueryKey,
          checklistQueryKey(parsed.data.noteId),
          noteVersionsQueryKey(parsed.data.noteId),
        ]
      : [notesQueryKey];
  };
}

function isChecklistEvent(
  definition: (typeof notesEvents)[number],
): definition is ChecklistEventDefinition {
  return (checklistEvents as readonly (typeof notesEvents)[number][]).includes(definition);
}

/** The queries each event of notes makes out of date. */
function queriesOf(definition: (typeof notesEvents)[number]) {
  if (isFolderEvent(definition)) return folderQueries;
  if (definition === noteSavedEvent) return noteSavedQueries;
  if (isChecklistEvent(definition)) return checklistQueries(definition);
  return noteQueries(definition);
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

/**
 * Private and shared notes: the notes at `/notes`, a new note at `/notes/new` (a checklist with
 * `?checklist=1`), each at `/notes/<id>`, its history at `/notes/<id>/history` and one of its
 * versions at `/notes/<id>/history/<version id>`.
 */
export const notesSurface: WebSurface = {
  key: NOTES_MODULE_KEY,
  navLabelKey: `${NOTES_MODULE_KEY}:name`,
  summaryKey: `${NOTES_MODULE_KEY}:summary`,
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
      validateSearch: validateNewNoteSearch,
      // Under 768px the draft's footer takes the bottom bar's place.
      staticData: { ownFooterOnPhone: true },
      component: NewNoteRoute,
    });
    const noteRoute = createRoute({
      getParentRoute: () => parent,
      path: "$noteId",
      component: NoteRoute,
    });
    const historyRoute = createRoute({
      getParentRoute: () => parent,
      path: "$noteId/history",
      component: HistoryRoute,
    });
    const versionRoute = createRoute({
      getParentRoute: () => parent,
      path: "$noteId/history/$versionId",
      component: VersionRoute,
    });
    // Their return types are given, so the routes' types don't depend on the components reading them.
    function NotesRoute(): ReactNode {
      return <NotesPage search={notesRoute.useSearch()} />;
    }
    function NewNoteRoute(): ReactNode {
      const { checklist = false } = newNoteRoute.useSearch();
      // Keyed by what it makes, so a note's draft never carries over to a checklist.
      return <NewNotePage key={String(checklist)} checklist={checklist} />;
    }
    function NoteRoute(): ReactNode {
      const { noteId } = noteRoute.useParams();
      // Keyed by the note, so a draft never carries over to another note.
      return <NotePage key={noteId} noteId={noteId} />;
    }
    // Keyed by the note alone: choosing another version keeps the page, and its list, as they are.
    function HistoryRoute(): ReactNode {
      const { noteId } = historyRoute.useParams();
      return <NoteHistoryPage key={noteId} noteId={noteId} versionId={undefined} />;
    }
    function VersionRoute(): ReactNode {
      const { noteId, versionId } = versionRoute.useParams();
      return <NoteHistoryPage key={noteId} noteId={noteId} versionId={versionId} />;
    }
    return [notesRoute, newNoteRoute, noteRoute, historyRoute, versionRoute];
  },
  liveQueries: Object.fromEntries(
    notesEvents.map((definition) => [definition.type, queriesOf(definition)]),
  ),
};
