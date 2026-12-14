import { z } from "zod";
import { defineRoute, noContent } from "../route.ts";

/** The module's key, which its routes, events and translation namespace carry. */
export const NOTES_MODULE_KEY = "notes";

/** docs/notes/spec.md, Private and shared notes: a title, Markdown text, never both empty. */
export const NOTE_TITLE_MAX_LENGTH = 200;
export const NOTE_TEXT_MAX_LENGTH = 100_000;
/** How much of a note's text its summary carries as a preview. */
export const NOTE_PREVIEW_LENGTH = 280;

export const noteIdSchema = z.uuid().describe("The note's id.");
const memberIdSchema = z.uuid();

export const noteTitleSchema = z
  .string()
  .trim()
  .max(NOTE_TITLE_MAX_LENGTH)
  .describe("The note's title, up to 200 characters once trimmed; may be empty when it has text.");

export const noteTextSchema = z
  .string()
  .max(NOTE_TEXT_MAX_LENGTH)
  .describe(
    "The note's text in Markdown, up to 100,000 characters; may be empty when it has a title.",
  );

const noteContentSchema = z
  .strictObject({ title: noteTitleSchema, text: noteTextSchema })
  .describe("The note's title and text; at least one of them is not empty.");

const noteFields = {
  id: noteIdSchema,
  ownerId: memberIdSchema.describe("The member who made the note and owns it."),
  title: z.string().describe("The note's title, empty when it has none."),
  shared: z.boolean().describe("Whether the family sees the note; false while it is private."),
  createdAt: z.iso.datetime().describe("When the note was made."),
  updatedAt: z.iso
    .datetime()
    .describe("When the note was last saved; sharing it or making it private isn't a save."),
  updatedBy: memberIdSchema.describe("The member who saved the note last."),
};

export const noteSchema = z
  .strictObject({
    ...noteFields,
    text: z.string().describe("The note's text in Markdown."),
  })
  .describe("A note, private to its owner or shared with the family.");

export type Note = z.infer<typeof noteSchema>;

export const noteSummarySchema = z
  .strictObject({
    ...noteFields,
    preview: z.string().describe("The first 280 characters of the note's text."),
  })
  .describe("A note as the list shows it, with a preview of its text.");

export type NoteSummary = z.infer<typeof noteSummarySchema>;

const noteParams = z.strictObject({ noteId: noteIdSchema });

/** Private and shared notes (docs/notes/spec.md), the core of the notes module. */
export const notesRoutes = {
  listNotes: defineRoute({
    method: "get",
    path: "/api/v1/notes/notes",
    operationId: "listNotes",
    description: "Lists the caller's own notes and the family's shared notes, last updated first.",
    module: NOTES_MODULE_KEY,
    access: "view",
    responses: {
      200: z
        .strictObject({
          notes: z
            .array(noteSummarySchema)
            .describe("The notes the caller sees, last updated first."),
        })
        .describe("The notes the caller sees."),
    },
  }),
  createNote: defineRoute({
    method: "post",
    path: "/api/v1/notes/notes",
    operationId: "createNote",
    description: "Makes a note owned by the caller; a new note is private.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: { body: noteContentSchema },
    responses: { 201: noteSchema.describe("The note made.") },
  }),
  getNote: defineRoute({
    method: "get",
    path: "/api/v1/notes/notes/:noteId",
    operationId: "getNote",
    description:
      "Gives a note; another member's private note, or another family's, is `not-found`.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: { params: noteParams },
    responses: { 200: noteSchema },
  }),
  saveNote: defineRoute({
    method: "put",
    path: "/api/v1/notes/notes/:noteId/content",
    operationId: "saveNote",
    description: "Saves a note's title and text, as saved by the caller.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: { params: noteParams, body: noteContentSchema },
    responses: { 200: noteSchema.describe("The note as it is now.") },
  }),
  shareNote: defineRoute({
    method: "put",
    path: "/api/v1/notes/notes/:noteId/shared",
    operationId: "shareNote",
    description:
      "Shares the caller's own note with the family; a shared note stays as it is. Anyone but the owner is `forbidden`.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: { params: noteParams },
    responses: { 200: noteSchema.describe("The note as it is now.") },
  }),
  makeNotePrivate: defineRoute({
    method: "delete",
    path: "/api/v1/notes/notes/:noteId/shared",
    operationId: "makeNotePrivate",
    description:
      "Makes the caller's own note private again; a private note stays as it is. Anyone but the owner is `forbidden`.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: { params: noteParams },
    responses: { 200: noteSchema.describe("The note as it is now.") },
  }),
  deleteNote: defineRoute({
    method: "delete",
    path: "/api/v1/notes/notes/:noteId",
    operationId: "deleteNote",
    description:
      "Deletes a note for good, with no bin: by its owner, or by a Parent or an admin when it is shared.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: { params: noteParams },
    responses: { 204: noContent("The note is deleted.") },
  }),
} as const;
