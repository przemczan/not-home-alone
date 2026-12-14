import { NOTES_MODULE_KEY } from "@nothomealone/contracts";

// Plain strings: the router's types know the platform's routes alone (src/router.tsx), so a
// surface's own paths can't be checked at build time anyway.

/** The notes screen. */
export const notesPath: string = `/${NOTES_MODULE_KEY}`;

/** The screen where a member writes a new note. */
export const newNotePath: string = `${notesPath}/new`;

/** One note's screen. */
export function notePath(noteId: string): string {
  return `${notesPath}/${encodeURIComponent(noteId)}`;
}
