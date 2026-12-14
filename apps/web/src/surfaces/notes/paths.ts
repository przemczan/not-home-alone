import { NOTES_MODULE_KEY } from "@nothomealone/contracts";

// Plain strings: the router's types know the platform's routes alone (src/router.tsx), so a
// surface's own paths can't be checked at build time anyway.

/** The notes screen. */
export const notesPath: string = `/${NOTES_MODULE_KEY}`;

/**
 * Which of the member's notes the notes screen shows, from its address
 * (`/notes?folder=<id>|none&archived=1`): one of their folders, No folder or every folder; their
 * Archive, or the notes not archived.
 */
export interface NotesSearch {
  readonly folder?: string;
  readonly archived?: true;
}

/**
 * The notes screen showing a place of the member's notebook, as an address `Link` and `navigate`
 * take as their `href`. Their `search` types know the platform's routes alone, so the search goes
 * in the address, and the route's `validateSearch` reads it back.
 */
export function notesViewHref({ folder, archived }: NotesSearch): string {
  const search = new URLSearchParams();
  if (folder !== undefined) search.set("folder", folder);
  if (archived === true) search.set("archived", "1");
  const query = search.toString();
  return query === "" ? notesPath : `${notesPath}?${query}`;
}

/** The screen where a member writes a new note. */
export const newNotePath: string = `${notesPath}/new`;

/** One note's screen. */
export function notePath(noteId: string): string {
  return `${notesPath}/${encodeURIComponent(noteId)}`;
}

/** What a note's screen reads of its address (`?checklist=1`): whether a new checklist starts. */
export interface NoteSearch {
  readonly checklist?: true;
}

/** A new checklist's note, its screen ready for the first item, as `navigate` takes its `href`. */
export function newChecklistHref(noteId: string): string {
  return `${notePath(noteId)}?checklist=1`;
}
