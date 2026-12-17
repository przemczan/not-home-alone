import { NOTE_TITLE_MAX_LENGTH, type Note } from "./note.ts";

/**
 * One Markdown marker at the start of a line: a heading's hashes, a quote's `>`, a list's bullet or
 * number, or a checklist's box. The ones that need a space after them don't match `#tag` or `**bold**`.
 */
const LEADING_MARKER = /^(?:#{1,6}(?=\s|$)|>|[-*+](?=\s|$)|\d+[.)](?=\s|$)|\[[ xX]\](?=\s|$))\s*/;

/**
 * What a link to the note shows: its title, else the first line of its text that says something,
 * stripped of its Markdown markers, cut to a title's length; empty for a note with neither.
 */
export function linkTitleOf(note: Pick<Note, "title" | "text">): string {
  if (note.title !== "") return note.title;
  for (const line of note.text.split(/\r\n|\r|\n/)) {
    const words = withoutMarkers(line);
    if (words !== "") return Array.from(words).slice(0, NOTE_TITLE_MAX_LENGTH).join("");
  }
  return "";
}

function withoutMarkers(line: string): string {
  let rest = line.trim();
  for (let match = LEADING_MARKER.exec(rest); match !== null; match = LEADING_MARKER.exec(rest)) {
    rest = rest.slice(match[0].length);
  }
  return rest.trim();
}
