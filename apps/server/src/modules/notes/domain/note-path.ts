/** A note's address in the web app. */
export function notePath(noteId: string): string {
  return `/notes/${encodeURIComponent(noteId)}`;
}
