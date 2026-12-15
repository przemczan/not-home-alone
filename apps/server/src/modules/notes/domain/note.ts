import { InvalidNote, NoteNotFound, NoteSavedSince } from "./errors.ts";
import type { Filing } from "./filing.ts";

/**
 * docs/notes/spec.md, Private and shared notes. The contracts hold the same numbers for the API's
 * validation; the domain keeps its own, as it imports nothing from the contracts.
 */
export const NOTE_TITLE_MAX_LENGTH = 200;
export const NOTE_TEXT_MAX_LENGTH = 100_000;
/** How much of a note's text its summary carries. */
export const NOTE_PREVIEW_LENGTH = 280;

/**
 * The colours of notes and folders: the eight member colours (docs/design-system/decisions/
 * 0007-member-colours.md), shown as their subtle tint.
 */
export const NOTE_COLOURS = [
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "violet",
  "pink",
] as const;
export type NoteColour = (typeof NOTE_COLOURS)[number];

/** Whether `colour` is one of the colours of notes and folders. */
export function isNoteColour(colour: string): colour is NoteColour {
  return (NOTE_COLOURS as readonly string[]).includes(colour);
}

/** A note, private to its owner or shared with the family; history comes later. */
export interface Note {
  readonly id: string;
  readonly familyId: string;
  /** The member who made the note; only they share it or make it private. */
  readonly ownerId: string;
  /** Trimmed, up to 200 characters; empty when the note has text. */
  readonly title: string;
  /** Markdown, up to 100,000 characters; empty when the note has a title. */
  readonly text: string;
  /** Whether the family sees the note; a new note is private. */
  readonly shared: boolean;
  readonly createdAt: Date;
  /** When the note was last saved; sharing it or making it private isn't a save. */
  readonly updatedAt: Date;
  /** The member who saved the note last. */
  readonly updatedBy: string;
  /** The same for every member; null for no colour. */
  readonly colour: NoteColour | null;
  /** 1 when made, one higher with each save; a save names the version it started from. */
  readonly version: number;
}

/**
 * A note as the list shows it: its text cut to its first characters, with the member's filing and
 * how many of its checklist items are ticked.
 */
export interface NoteSummary extends Omit<Note, "text"> {
  readonly preview: string;
  readonly filing: Filing;
  readonly checklistCount: number;
  readonly checklistTickedCount: number;
}

/** The member who reads or changes a note, as the note rules need them. */
export interface NoteMember {
  readonly memberId: string;
  readonly role: "parent" | "child";
  readonly isAdmin: boolean;
}

/** A note's title and text, as a member writes them. */
export interface NoteContent {
  readonly title: string;
  readonly text: string;
}

/**
 * A new private note, owned by the member who made it, its content checked against the rules. A
 * note made with checklist items may have neither a title nor text.
 */
export function newNote(details: {
  readonly id: string;
  readonly familyId: string;
  readonly ownerId: string;
  readonly content: NoteContent;
  readonly hasChecklist?: boolean;
  readonly at: Date;
}): Note {
  return {
    id: details.id,
    familyId: details.familyId,
    ownerId: details.ownerId,
    ...checkedContent(details.content, { mayBeEmpty: details.hasChecklist === true }),
    shared: false,
    createdAt: details.at,
    updatedAt: details.at,
    updatedBy: details.ownerId,
    colour: null,
    version: 1,
  };
}

/**
 * The note with new content, saved by `by`, one version higher; saving the same content still
 * counts as a change. Throws `NoteSavedSince` when the save started from an older version than the
 * note's (docs/notes/decisions/0003-version-check-on-save.md).
 */
export function saved(
  note: Note,
  content: NoteContent,
  baseVersion: number,
  by: string,
  at: Date,
): Note {
  if (baseVersion !== note.version) throw new NoteSavedSince();
  return {
    ...note,
    ...checkedContent(content),
    updatedAt: at,
    updatedBy: by,
    version: note.version + 1,
  };
}

/**
 * The note shared with the family, or made private again. Who saved it last, and when, stay, so
 * "Saved by" names the save it shows the time of.
 */
export function withSharing(note: Note, shared: boolean): Note {
  return { ...note, shared };
}

/**
 * The note in another colour, or none. A colour isn't a save: who saved the note last, and when,
 * stay, so the list's order doesn't change.
 */
export function recoloured(note: Note, colour: string | null): Note {
  if (colour !== null && !isNoteColour(colour)) {
    throw new InvalidNote("A note's colour is one of the member colours, or none.");
  }
  return { ...note, colour };
}

/** Whether the member sees the note: its owner always, anyone else once it is shared. */
export function canSee(note: Note, member: NoteMember): boolean {
  return note.ownerId === member.memberId || note.shared;
}

/**
 * The note, when the member sees it: the one gate of every read and write by id. A note they don't
 * see is not found, as is one that doesn't exist.
 */
export function seenBy(note: Note | undefined, member: NoteMember): Note {
  if (note === undefined || !canSee(note, member)) throw new NoteNotFound();
  return note;
}

/** Whether the member may share the note or make it private again: its owner only. */
export function canShare(note: Note, member: NoteMember): boolean {
  return note.ownerId === member.memberId;
}

/** Whether the member may delete the note: its owner, or a Parent or an admin once it is shared. */
export function canDelete(note: Note, member: NoteMember): boolean {
  if (note.ownerId === member.memberId) return true;
  return note.shared && (member.role === "parent" || member.isAdmin);
}

/**
 * A note's content as stored: the title trimmed, each within its length, never both empty unless
 * the note has checklist items.
 */
function checkedContent(
  content: NoteContent,
  options: { readonly mayBeEmpty: boolean } = { mayBeEmpty: false },
): NoteContent {
  const title = content.title.trim();
  if (title.length > NOTE_TITLE_MAX_LENGTH) {
    throw new InvalidNote(
      `A note's title has at most ${String(NOTE_TITLE_MAX_LENGTH)} characters.`,
    );
  }
  if (content.text.length > NOTE_TEXT_MAX_LENGTH) {
    throw new InvalidNote(`A note's text has at most ${String(NOTE_TEXT_MAX_LENGTH)} characters.`);
  }
  if (!options.mayBeEmpty && title === "" && content.text.trim() === "") {
    throw new InvalidNote("A note has a title or some text.");
  }
  return { title, text: content.text };
}
