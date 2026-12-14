import { z } from "zod";
import { defineLiveEvent, type LiveEventPayload } from "../live-updates/events.ts";
import {
  checklistItemIdSchema,
  folderIdSchema,
  noteIdSchema,
  noteVersionSchema,
} from "./routes.ts";

/** A note was made; only its owner hears it, as a new note is private. */
export const noteCreatedEvent = defineLiveEvent("notes.note-created", {
  noteId: noteIdSchema,
});

/** A note's title or text was saved, naming who saved it and the version it now is; never its text. */
export const noteSavedEvent = defineLiveEvent("notes.note-saved", {
  noteId: noteIdSchema,
  savedBy: z.uuid().describe("The member who saved the note."),
  version: noteVersionSchema.describe("The note's version after the save."),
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

/** A note's colour changed; its last updated stays, as a colour change isn't a save. */
export const noteRecolouredEvent = defineLiveEvent("notes.note-recoloured", {
  noteId: noteIdSchema,
});

/**
 * The member filed, pinned, unpinned, archived or unarchived a note; only that member's own
 * devices hear it, as filing is theirs alone.
 */
export const noteFiledEvent = defineLiveEvent("notes.note-filed", {
  noteId: noteIdSchema,
});

/** The member made, renamed or recoloured a folder of theirs; only their own devices hear it. */
export const folderSavedEvent = defineLiveEvent("notes.folder-saved", {
  folderId: folderIdSchema,
});

/** The member deleted a folder of theirs, its notes now in No folder; only their own devices hear it. */
export const folderDeletedEvent = defineLiveEvent("notes.folder-deleted", {
  folderId: folderIdSchema,
});

const checklistItemFields = {
  noteId: noteIdSchema,
  itemId: checklistItemIdSchema,
};

/** An item was added to a note's checklist. */
export const checklistItemAddedEvent = defineLiveEvent(
  "notes.checklist-item-added",
  checklistItemFields,
);

/** A checklist item's text or indent changed. */
export const checklistItemChangedEvent = defineLiveEvent(
  "notes.checklist-item-changed",
  checklistItemFields,
);

/** A checklist item was ticked; ticking a ticked item sends none. */
export const checklistItemTickedEvent = defineLiveEvent(
  "notes.checklist-item-ticked",
  checklistItemFields,
);

/** A checklist item was unticked; unticking an item not ticked sends none. */
export const checklistItemUntickedEvent = defineLiveEvent(
  "notes.checklist-item-unticked",
  checklistItemFields,
);

/** A checklist item moved within its checklist. */
export const checklistItemMovedEvent = defineLiveEvent(
  "notes.checklist-item-moved",
  checklistItemFields,
);

/** A checklist item was deleted. */
export const checklistItemDeletedEvent = defineLiveEvent(
  "notes.checklist-item-deleted",
  checklistItemFields,
);

/** Every live event of notes; they carry ids only. */
export const notesEvents = [
  noteCreatedEvent,
  noteSavedEvent,
  noteShownEvent,
  noteHiddenEvent,
  noteDeletedEvent,
  noteRecolouredEvent,
  noteFiledEvent,
  folderSavedEvent,
  folderDeletedEvent,
  checklistItemAddedEvent,
  checklistItemChangedEvent,
  checklistItemTickedEvent,
  checklistItemUntickedEvent,
  checklistItemMovedEvent,
  checklistItemDeletedEvent,
] as const;

export type NotesLiveEvent = LiveEventPayload<(typeof notesEvents)[number]>;
