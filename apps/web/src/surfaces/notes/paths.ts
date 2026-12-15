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

/** The same screen, starting a new checklist rather than a note. */
export const newChecklistPath: string = `${newNotePath}?checklist=1`;

/** What the new note screen reads of its address (`?checklist=1`): whether it starts a checklist. */
export interface NewNoteSearch {
  readonly checklist?: true;
}

/** One note's screen. */
export function notePath(noteId: string): string {
  return `${notesPath}/${encodeURIComponent(noteId)}`;
}

/** A note's history: its versions, newest first. */
export function noteHistoryPath(noteId: string): string {
  return `${notePath(noteId)}/history`;
}

/** One version from a note's history. */
export function noteVersionPath(noteId: string, versionId: string): string {
  return `${noteHistoryPath(noteId)}/${encodeURIComponent(versionId)}`;
}
