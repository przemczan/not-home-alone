import { z } from "zod";
import { memberColours } from "../accounts.ts";
import { madeThroughFields } from "../made-through.ts";
import { defineRoute, noContent } from "../route.ts";

/** The module's key, which its routes, events and translation namespace carry. */
export const NOTES_MODULE_KEY = "notes";

/** docs/notes/spec.md, Private and shared notes: a title, Markdown text, never both empty. */
export const NOTE_TITLE_MAX_LENGTH = 200;
export const NOTE_TEXT_MAX_LENGTH = 100_000;
/** How much of a note's text its summary carries as a preview. */
export const NOTE_PREVIEW_LENGTH = 280;

/** docs/notes/spec.md, Folders, pins and archive: a folder's name, trimmed. */
export const FOLDER_NAME_MAX_LENGTH = 40;

/** docs/notes/spec.md, Editing at the same time: a note's checklist and its items. */
export const CHECKLIST_MAX_ITEMS = 200;
export const CHECKLIST_ITEM_TEXT_MAX_LENGTH = 200;
/** How deep an item may be indented, 0 for none; one level for now. */
export const CHECKLIST_MAX_INDENT = 1;

export const noteIdSchema = z.uuid().describe("The note's id.");
export const folderIdSchema = z.uuid().describe("The folder's id.");
export const checklistItemIdSchema = z.uuid().describe("The checklist item's id.");
const memberIdSchema = z.uuid();

/** A note's and a folder's colours are the eight member colours, shown as their subtle tint. */
export const noteColourSchema = z
  .enum(memberColours)
  .nullable()
  .describe("The note's colour, the same for every member; null for no colour.");
export type NoteColour = z.infer<typeof noteColourSchema>;

export const folderColourSchema = z.enum(memberColours).describe("The folder's colour.");
export type FolderColour = z.infer<typeof folderColourSchema>;

export const folderNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(FOLDER_NAME_MAX_LENGTH)
  .describe("The folder's name, 1 to 40 characters once trimmed; names may repeat.");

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

export const noteVersionSchema = z
  .int()
  .min(1)
  .describe(
    "The version of the note's title and text, 1 when made and one higher with each save; checklist changes leave it.",
  );

const noteSaveSchema = z
  .strictObject({
    title: noteTitleSchema,
    text: noteTextSchema,
    baseVersion: noteVersionSchema.describe(
      "The version the caller's edit started from; a save from an older version is `note-saved-since`.",
    ),
  })
  .describe(
    "The note's title and text, at least one of them not empty, and the version the edit started from.",
  );

export const checklistItemTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(CHECKLIST_ITEM_TEXT_MAX_LENGTH)
  .describe("The item's text, 1 to 200 characters once trimmed.");

export const checklistIndentSchema = z
  .int()
  .min(0)
  .max(CHECKLIST_MAX_INDENT)
  .describe("How far the item is indented: 0 for none, 1 for one level.");

const newChecklistItemSchema = z
  .strictObject({ text: checklistItemTextSchema, indent: checklistIndentSchema.default(0) })
  .describe("A checklist item as a new note's draft holds it.");

export type NewChecklistItem = z.input<typeof newChecklistItemSchema>;

const newNoteSchema = z
  .strictObject({
    title: noteTitleSchema,
    text: noteTextSchema,
    checklist: z
      .array(newChecklistItemSchema)
      .max(CHECKLIST_MAX_ITEMS)
      .optional()
      .describe("The note's checklist items in their order, up to 200; none when left out."),
  })
  .describe(
    "The note's title, text and checklist; at least one of them is not empty, a title, some text or an item.",
  );

export type NewNote = z.input<typeof newNoteSchema>;

const afterItemIdSchema = checklistItemIdSchema
  .nullable()
  .describe("The item it goes after; null to make it the first.");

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
  colour: noteColourSchema,
  folderId: folderIdSchema
    .nullable()
    .describe("The caller's own folder the note is filed in; null for No folder."),
  pinned: z.boolean().describe("Whether the caller pinned the note, for themselves only."),
  archived: z.boolean().describe("Whether the caller archived the note, for themselves only."),
  version: noteVersionSchema,
  ...madeThroughFields,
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
    checklistCount: z.int().min(0).describe("How many items the note's checklist has."),
    checklistTickedCount: z.int().min(0).describe("How many of its checklist items are ticked."),
  })
  .describe("A note as the list shows it, with a preview of its text.");

export type NoteSummary = z.infer<typeof noteSummarySchema>;

const noteParams = z.strictObject({ noteId: noteIdSchema });
const folderParams = z.strictObject({ folderId: folderIdSchema });
const checklistItemParams = z.strictObject({ itemId: checklistItemIdSchema });

export const checklistItemSchema = z
  .strictObject({
    id: checklistItemIdSchema,
    noteId: noteIdSchema.describe("The note whose checklist holds the item."),
    text: z.string().describe("The item's text."),
    indent: checklistIndentSchema,
    position: z.int().min(0).describe("Where the item is in the checklist, 0 for the first."),
    tickedBy: memberIdSchema
      .nullable()
      .describe("The member who ticked the item, or null while it isn't ticked."),
    tickedAt: z.iso.datetime().nullable().describe("When the item was ticked, or null."),
    addedBy: memberIdSchema.describe("The member who added the item."),
    addedAt: z.iso.datetime().describe("When the item was added."),
    updatedBy: memberIdSchema.describe("The member who changed its text, indent or place last."),
    updatedAt: z.iso.datetime().describe("When its text, indent or place last changed."),
  })
  .describe("An item of a note's checklist, saved on its own.");

export type ChecklistItem = z.infer<typeof checklistItemSchema>;

const checklistItemResponse = checklistItemSchema.describe("The item as it is now.");

/** The "No folder" place of a member's notebook, as the notes list's `folder` filter names it. */
export const NO_FOLDER = "none";

export const notesFilterSchema = z
  .strictObject({
    folder: z
      .union([folderIdSchema, z.literal(NO_FOLDER)])
      .optional()
      .describe(
        "Only the notes the caller filed in this folder of theirs, or `none` for No folder; every folder when left out.",
      ),
    archived: z
      .enum(["true", "false"])
      .default("false")
      .transform((archived) => archived === "true")
      .describe(
        "`true` for the caller's Archive, `false` (the default) for the notes not archived.",
      ),
  })
  .describe("Which of the caller's notes to list.");

export const noteFolderSchema = z
  .strictObject({
    id: folderIdSchema,
    name: z.string().describe("The folder's name."),
    colour: folderColourSchema,
    noteCount: z
      .number()
      .int()
      .nonnegative()
      .describe("How many notes the caller sees in the folder, not counting archived ones."),
  })
  .describe("One of the caller's own folders; no other member sees it.");

export type NoteFolder = z.infer<typeof noteFolderSchema>;

const folderDetailsSchema = z
  .strictObject({ name: folderNameSchema, colour: folderColourSchema })
  .describe("The folder's name and colour.");

const filedNoteResponse = noteSchema.describe("The note as it is now for the caller.");

/** docs/notes/spec.md, Version history: how many versions each note keeps. */
export const NOTE_VERSIONS_KEPT = 20;

export const noteVersionIdSchema = z.uuid().describe("The id of one of the note's versions.");

/** How a version was made: by saving the note's content, or by restoring an earlier version. */
export const noteVersionKinds = ["save", "restore"] as const;
export type NoteVersionKind = (typeof noteVersionKinds)[number];

const noteVersionEntryFields = {
  id: noteVersionIdSchema,
  number: z
    .int()
    .min(1)
    .describe(
      "The version's number in the note's history, 1 for the first; never reused once older versions are dropped.",
    ),
  kind: z
    .enum(noteVersionKinds)
    .describe("`save` for a change to the note's content, `restore` for a restored version."),
  restoredFromNumber: z
    .int()
    .min(1)
    .nullable()
    .describe("The number of the version a `restore` brought back; null for a `save`."),
  savedBy: memberIdSchema.describe(
    "The member who saved the version; a removed member's id stays.",
  ),
  savedAt: z.iso.datetime().describe("When the version was last saved."),
  title: z.string().describe("The note's title in this version, empty when it had none."),
};

export const noteVersionEntrySchema = z
  .strictObject(noteVersionEntryFields)
  .describe("One version in a note's history, as its list shows it.");

export type NoteVersionEntry = z.infer<typeof noteVersionEntrySchema>;

export const noteVersionChecklistItemSchema = z
  .strictObject({
    id: checklistItemIdSchema,
    text: z.string().describe("The item's text."),
    indent: checklistIndentSchema,
    position: z.int().min(0).describe("Where the item was in the checklist, 0 for the first."),
    ticked: z.boolean().describe("Whether the item was ticked when the version was saved."),
  })
  .describe("A checklist item as the version holds it.");

export type NoteVersionChecklistItem = z.infer<typeof noteVersionChecklistItemSchema>;

export const noteVersionDetailsSchema = z
  .strictObject({
    ...noteVersionEntryFields,
    text: z.string().describe("The note's text in Markdown in this version."),
    checklistItems: z
      .array(noteVersionChecklistItemSchema)
      .describe("The note's checklist items in this version, in their order."),
  })
  .describe("One version of a note: its title, text and checklist items.");

export type NoteVersionDetails = z.infer<typeof noteVersionDetailsSchema>;

const noteVersionParams = z.strictObject({ noteId: noteIdSchema, versionId: noteVersionIdSchema });

/** Private and shared notes (docs/notes/spec.md), the core of the notes module. */
export const notesRoutes = {
  listNotes: defineRoute({
    method: "get",
    path: "/api/v1/notes/notes",
    operationId: "listNotes",
    description:
      "Lists the caller's own notes and the family's shared notes, pinned first (latest pinned first), then last updated first; filtered by the caller's own folder and Archive.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: { query: notesFilterSchema },
    responses: {
      200: z
        .strictObject({
          notes: z
            .array(noteSummarySchema)
            .describe("The notes the caller sees, pinned first, then last updated first."),
        })
        .describe("The notes the caller sees."),
    },
  }),
  createNote: defineRoute({
    method: "post",
    path: "/api/v1/notes/notes",
    operationId: "createNote",
    description:
      "Makes a note owned by the caller, with its checklist items when given; a new note is private, and its version 1 holds the items.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: { body: newNoteSchema },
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
    description:
      "Saves a note's title and text, as saved by the caller, with its version one higher. A save whose `baseVersion` isn't the note's version is `note-saved-since` and saves nothing.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: { params: noteParams, body: noteSaveSchema },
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
  recolourNote: defineRoute({
    method: "put",
    path: "/api/v1/notes/notes/:noteId/colour",
    operationId: "recolourNote",
    description:
      "Sets a note's colour, the same for every member, or clears it; not a save, so the note's last updated stays.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: {
      params: noteParams,
      body: z.strictObject({ colour: noteColourSchema }).describe("The note's new colour."),
    },
    responses: { 200: noteSchema.describe("The note as it is now.") },
  }),
  fileNote: defineRoute({
    method: "put",
    path: "/api/v1/notes/notes/:noteId/folder",
    operationId: "fileNote",
    description:
      "Files a note the caller sees in one of their own folders, or in No folder, for the caller only. Another member's folder is `not-found`.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: {
      params: noteParams,
      body: z
        .strictObject({
          folderId: folderIdSchema
            .nullable()
            .describe("The caller's own folder; null for No folder."),
        })
        .describe("Where the caller files the note."),
    },
    responses: { 200: filedNoteResponse },
  }),
  pinNote: defineRoute({
    method: "put",
    path: "/api/v1/notes/notes/:noteId/pin",
    operationId: "pinNote",
    description:
      "Pins a note the caller sees, for the caller only; a pinned note stays as it is, and an archived one leaves the Archive.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: { params: noteParams },
    responses: { 200: filedNoteResponse },
  }),
  unpinNote: defineRoute({
    method: "delete",
    path: "/api/v1/notes/notes/:noteId/pin",
    operationId: "unpinNote",
    description: "Unpins a note the caller sees, for the caller only.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: { params: noteParams },
    responses: { 200: filedNoteResponse },
  }),
  archiveNote: defineRoute({
    method: "put",
    path: "/api/v1/notes/notes/:noteId/archived",
    operationId: "archiveNote",
    description:
      "Archives a note the caller sees, for the caller only, and unpins it; it then shows only in their Archive.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: { params: noteParams },
    responses: { 200: filedNoteResponse },
  }),
  unarchiveNote: defineRoute({
    method: "delete",
    path: "/api/v1/notes/notes/:noteId/archived",
    operationId: "unarchiveNote",
    description: "Brings a note the caller archived back from their Archive.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: { params: noteParams },
    responses: { 200: filedNoteResponse },
  }),
  listNoteFolders: defineRoute({
    method: "get",
    path: "/api/v1/notes/folders",
    operationId: "listNoteFolders",
    description: "Lists the caller's own folders, by name.",
    module: NOTES_MODULE_KEY,
    access: "view",
    responses: {
      200: z
        .strictObject({
          folders: z.array(noteFolderSchema).describe("The caller's folders, by name."),
        })
        .describe("The caller's folders."),
    },
  }),
  makeNoteFolder: defineRoute({
    method: "post",
    path: "/api/v1/notes/folders",
    operationId: "makeNoteFolder",
    description: "Makes a folder of the caller's own; no other member sees it.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: { body: folderDetailsSchema },
    responses: { 201: noteFolderSchema.describe("The folder made.") },
  }),
  changeNoteFolder: defineRoute({
    method: "put",
    path: "/api/v1/notes/folders/:folderId",
    operationId: "changeNoteFolder",
    description:
      "Renames and recolours one of the caller's folders. Another member's folder is `not-found`.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: { params: folderParams, body: folderDetailsSchema },
    responses: { 200: noteFolderSchema.describe("The folder as it is now.") },
  }),
  deleteNoteFolder: defineRoute({
    method: "delete",
    path: "/api/v1/notes/folders/:folderId",
    operationId: "deleteNoteFolder",
    description:
      "Deletes one of the caller's folders; its notes move to No folder, never deleted. Another member's folder is `not-found`.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: { params: folderParams },
    responses: { 204: noContent("The folder is deleted.") },
  }),
  listChecklistItems: defineRoute({
    method: "get",
    path: "/api/v1/notes/notes/:noteId/checklist-items",
    operationId: "listChecklistItems",
    description: "Lists the items of a note's checklist, in their order.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: { params: noteParams },
    responses: {
      200: z
        .strictObject({
          items: z
            .array(checklistItemSchema)
            .describe("The note's checklist items, in their order."),
        })
        .describe("The note's checklist."),
    },
  }),
  addChecklistItem: defineRoute({
    method: "post",
    path: "/api/v1/notes/notes/:noteId/checklist-items",
    operationId: "addChecklistItem",
    description:
      "Adds an item to a note's checklist, which holds at most 200; the note's version stays.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: {
      params: noteParams,
      body: z
        .strictObject({
          text: checklistItemTextSchema,
          indent: checklistIndentSchema.default(0),
          afterItemId: afterItemIdSchema
            .optional()
            .describe(
              "The item it goes after; null to make it the first, left out to make it the last.",
            ),
        })
        .describe("The new item."),
    },
    responses: { 201: checklistItemSchema.describe("The item added.") },
  }),
  changeChecklistItem: defineRoute({
    method: "patch",
    path: "/api/v1/notes/checklist-items/:itemId",
    operationId: "changeChecklistItem",
    description: "Changes an item's text or indent; the note's version stays.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: {
      params: checklistItemParams,
      body: z
        .strictObject({
          text: checklistItemTextSchema.optional(),
          indent: checklistIndentSchema.optional(),
        })
        .refine((change) => change.text !== undefined || change.indent !== undefined, {
          message: "Give the text, the indent or both.",
        })
        .describe("The item's new text, indent or both."),
    },
    responses: { 200: checklistItemResponse },
  }),
  tickChecklistItem: defineRoute({
    method: "put",
    path: "/api/v1/notes/checklist-items/:itemId/ticked",
    operationId: "tickChecklistItem",
    description: "Ticks an item; a ticked item stays as it is. The note's version stays.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: { params: checklistItemParams },
    responses: { 200: checklistItemResponse },
  }),
  untickChecklistItem: defineRoute({
    method: "delete",
    path: "/api/v1/notes/checklist-items/:itemId/ticked",
    operationId: "untickChecklistItem",
    description: "Unticks an item; an item not ticked stays as it is. The note's version stays.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: { params: checklistItemParams },
    responses: { 200: checklistItemResponse },
  }),
  moveChecklistItem: defineRoute({
    method: "put",
    path: "/api/v1/notes/checklist-items/:itemId/position",
    operationId: "moveChecklistItem",
    description: "Moves an item within its checklist; the note's version stays.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: {
      params: checklistItemParams,
      body: z.strictObject({ afterItemId: afterItemIdSchema }).describe("Where the item goes."),
    },
    responses: { 200: checklistItemResponse },
  }),
  deleteChecklistItem: defineRoute({
    method: "delete",
    path: "/api/v1/notes/checklist-items/:itemId",
    operationId: "deleteChecklistItem",
    description: "Deletes an item from its checklist; the note's version stays.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: { params: checklistItemParams },
    responses: { 204: noContent("The item is deleted.") },
  }),
  listNoteVersions: defineRoute({
    method: "get",
    path: "/api/v1/notes/notes/:noteId/versions",
    operationId: "listNoteVersions",
    description:
      "Lists a note's versions, newest first, at most 20. Whoever sees the note sees its history; another member's private note is `not-found`.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: { params: noteParams },
    responses: {
      200: z
        .strictObject({
          versions: z
            .array(noteVersionEntrySchema)
            .max(NOTE_VERSIONS_KEPT)
            .describe("The note's versions, newest first."),
        })
        .describe("The note's history."),
    },
  }),
  getNoteVersion: defineRoute({
    method: "get",
    path: "/api/v1/notes/notes/:noteId/versions/:versionId",
    operationId: "getNoteVersion",
    description:
      "Gives one version of a note, with its text and checklist items; a version that isn't the note's, or was dropped, is `not-found`.",
    module: NOTES_MODULE_KEY,
    access: "view",
    request: { params: noteVersionParams },
    responses: { 200: noteVersionDetailsSchema },
  }),
  restoreNoteVersion: defineRoute({
    method: "post",
    path: "/api/v1/notes/notes/:noteId/versions/:versionId/restore",
    operationId: "restoreNoteVersion",
    description:
      "Restores a version of a note: its title, text and checklist items, as saved by the caller, with the note's version one higher. The version it replaces stays in the history, and the restore adds a version of its own. A private note's version is restored by its owner only.",
    module: NOTES_MODULE_KEY,
    access: "edit",
    request: { params: noteVersionParams },
    responses: { 200: noteSchema.describe("The note as it is now.") },
  }),
} as const;
