import { z } from "zod";
import { defineLiveEvent, type LiveEventPayload } from "../live-updates/events.ts";
import { noteIdSchema } from "./routes.ts";

/** A note was made; only its owner hears it, as a new note is private. */
export const noteCreatedEvent = defineLiveEvent("notes.note-created", {
  noteId: noteIdSchema,
});

/** A note's title or text was saved, naming who saved it; never its text. */
export const noteSavedEvent = defineLiveEvent("notes.note-saved", {
  noteId: noteIdSchema,
  savedBy: z.uuid().describe("The member who saved the note."),
});

/** A note was shared with the family (item-shown); sharing a shared note sends none. */
export const noteShownEvent = defineLiveEvent("notes.note-shown", {
  noteId: noteIdSchema,
});

/** A note was made private again (item-hidden); making a private note private sends none. */
export const noteHiddenEvent = defineLiveEvent("notes.note-hidden", {
  noteId: noteIdSchema,
});

/** A note was deleted, for good. */
export const noteDeletedEvent = defineLiveEvent("notes.note-deleted", {
  noteId: noteIdSchema,
});

/** Every live event of notes; they carry ids only. */
export const notesEvents = [
  noteCreatedEvent,
  noteSavedEvent,
  noteShownEvent,
  noteHiddenEvent,
  noteDeletedEvent,
] as const;

export type NotesLiveEvent = LiveEventPayload<(typeof notesEvents)[number]>;
