import { z } from "zod";
import {
  STORED_FILE_DOWNLOAD_DESCRIPTION,
  storedFileRequestHeaders,
  storedFileResponses,
} from "../files.ts";
import { defineRoute, noContent } from "../route.ts";
import { searchQuerySchema } from "../search.ts";

/** The module's key, which its routes, events and translation namespace carry. */
export const DOCUMENTS_MODULE_KEY = "documents";

/** docs/documents/spec.md, A document: its title, trimmed, and its note. */
export const DOCUMENT_TITLE_MAX_LENGTH = 200;
export const DOCUMENT_NOTE_MAX_LENGTH = 5000;
/** docs/documents/spec.md, A document: how many files it has at once, one at least. */
export const DOCUMENT_FILES_MAX = 10;

/** docs/documents/spec.md, Categories: fixed, in the order the apps show them. */
export const documentCategories = [
  "warranties",
  "insurance",
  "car",
  "home",
  "identity",
  "health",
  "money",
  "contracts",
  "school-and-work",
  "other",
] as const;
export type DocumentCategory = (typeof documentCategories)[number];

/** Who sees a document besides its owner (docs/documents/decisions/0001-private-until-shared.md). */
export const documentSharings = ["private", "family", "chosen"] as const;
export type DocumentSharing = (typeof documentSharings)[number];

/** docs/documents/spec.md, Reminders: how long before the date, the latest reminder first. */
export const documentReminderChoices = [
  "on-the-day",
  "1-day",
  "3-days",
  "1-week",
  "2-weeks",
  "1-month",
  "2-months",
  "3-months",
  "6-months",
] as const;
export type DocumentReminderChoice = (typeof documentReminderChoices)[number];
/** docs/documents/spec.md, Reminders: how many a document has at most. */
export const DOCUMENT_REMINDERS_MAX = 5;

export const documentIdSchema = z.uuid().describe("The document's id.");
const documentFileIdSchema = z.uuid().describe("The file's id.");
const memberIdSchema = z.uuid();

const categorySchema = z.enum(documentCategories);
const sharingSchema = z.enum(documentSharings);

const reminderChoiceSchema = z.enum(documentReminderChoices);

const versionSchema = z
  .int()
  .min(1)
  .describe(
    "The document's version, 1 when added and one higher with each edit or Renew; changing who sees it or its reminders leaves it.",
  );

const baseVersionSchema = versionSchema.describe(
  "The version the caller started from; an older one than the document has now is `document-changed-since`.",
);

export const documentTitleSchema = z
  .string()
  .trim()
  .min(1)
  .max(DOCUMENT_TITLE_MAX_LENGTH)
  .describe("The document's title, 1 to 200 characters once trimmed.");

export const documentNoteSchema = z
  .string()
  .trim()
  .max(DOCUMENT_NOTE_MAX_LENGTH)
  .describe("Plain text, up to 5,000 characters once trimmed; empty for none.");

const expiresOnSchema = z.iso
  .date()
  .nullable()
  .describe("The last day the document is valid, its expiry or renewal date; null for none.");

export const documentFileSchema = z
  .strictObject({
    id: documentFileIdSchema,
    name: z.string().describe("The file's name; a HEIC photo's ends in `.jpg`, as it is stored."),
    mediaType: z
      .string()
      .describe("What the server found the file to be: an image type, or `application/pdf`."),
    size: z.int().min(0).describe("The stored file's size in bytes."),
    addedBy: memberIdSchema.describe("The member who added the file."),
    downloadUrl: z.string().describe("Where the file opens or downloads from."),
    thumbnailUrl: z
      .string()
      .nullable()
      .describe("A photo's WebP thumbnail, at most 400 px on its long side; null for a PDF."),
    displayUrl: z
      .string()
      .nullable()
      .describe("A photo's WebP display copy, at most 1600 px on its long side; null for a PDF."),
    width: z.int().min(1).nullable().describe("A photo's width in pixels; null for a PDF."),
    height: z.int().min(1).nullable().describe("A photo's height in pixels; null for a PDF."),
  })
  .describe("A photo or a PDF of a document.");
export type DocumentFile = z.infer<typeof documentFileSchema>;

const documentActionsSchema = z
  .strictObject({
    edit: z
      .boolean()
      .describe("Change its title, category, note, date and files, and renew it: edit is enough."),
    share: z
      .boolean()
      .describe(
        "Change who sees it: its owner with edit, or any member with edit who sees it once its owner is removed.",
      ),
    remind: z
      .boolean()
      .describe("Change when it reminds and who is reminded: whoever may share it."),
    makePrivate: z
      .boolean()
      .describe("Make it private: as `share`, but never for a document whose owner is removed."),
    delete: z
      .boolean()
      .describe("Delete it: whoever may share it, a Parent or an admin, with edit."),
  })
  .describe("What the caller may do with the document now.");

const summaryFields = {
  id: documentIdSchema,
  ownerId: memberIdSchema.describe("The member who added it, who may be removed since."),
  title: z.string().describe("The document's title."),
  category: categorySchema.describe("The document's one category."),
  expiresOn: expiresOnSchema,
  sharing: sharingSchema.describe(
    "Who sees it besides its owner: nobody, every member with view on Documents, or the members chosen.",
  ),
  chosenMemberIds: z
    .array(memberIdSchema)
    .describe(
      "The members its owner chose, in no particular order; empty unless `sharing` is `chosen`. One whose permission on Documents is none stays chosen but sees nothing.",
    ),
  version: versionSchema,
  createdAt: z.iso.datetime().describe("When the document was added."),
  updatedAt: z.iso
    .datetime()
    .describe("When it was last edited or renewed; changing who sees it isn't an edit."),
  updatedBy: memberIdSchema
    .nullable()
    .describe(
      "The member who last edited or renewed it, who may be removed since; null when it isn't known.",
    ),
  actions: documentActionsSchema,
};

export const documentSummarySchema = z
  .strictObject({
    ...summaryFields,
    fileCount: z.int().min(1).describe("How many files it has now, earlier versions' left out."),
  })
  .describe("A document as the list shows it.");
export type DocumentSummary = z.infer<typeof documentSummarySchema>;

export const earlierDocumentVersionSchema = z
  .strictObject({
    id: z.uuid().describe("The earlier version's id."),
    expiresOn: expiresOnSchema,
    files: z.array(documentFileSchema).describe("Its files, in their order."),
    renewedBy: memberIdSchema.describe("The member who renewed the document, replacing this."),
    renewedAt: z.iso.datetime().describe("When the document was renewed, replacing this."),
  })
  .describe("The date and files a Renew replaced; read-only.");
export type EarlierDocumentVersion = z.infer<typeof earlierDocumentVersionSchema>;

export const documentSchema = z
  .strictObject({
    ...summaryFields,
    note: z.string().describe("Plain text; empty when it has none."),
    reminders: z
      .array(reminderChoiceSchema)
      .describe(
        "How long before its date it reminds, the latest reminder first; empty for no reminders. Kept while it has no date.",
      ),
    remindedMemberIds: z
      .array(memberIdSchema)
      .describe(
        "The members picked to be reminded besides its owner, in no particular order. One whose permission on Documents is none stays picked but gets nothing.",
      ),
    files: z.array(documentFileSchema).describe("The files it has now, in their order."),
    history: z
      .array(earlierDocumentVersionSchema)
      .describe("Its earlier versions, the newest first; empty when it was never renewed."),
  })
  .describe("A document with its files, who sees it, who is reminded and its history.");
export type FamilyDocument = z.infer<typeof documentSchema>;

export const documentMemberSchema = z
  .strictObject({
    memberId: memberIdSchema.describe("The member's id."),
    displayName: z.string().describe("The member's display name."),
  })
  .describe("A member with view or edit on Documents.");
export type DocumentMember = z.infer<typeof documentMemberSchema>;

const uploadedFileIdsSchema = z
  .array(documentFileIdSchema)
  .describe(
    "1 to 10 distinct files, by the `Upload-File-Id` of the caller's finished uploads, in the order they show; each a photo or a PDF.",
  );

const contentFields = {
  title: documentTitleSchema,
  note: documentNoteSchema.default(""),
  expiresOn: expiresOnSchema.default(null),
};

const newDocumentSchema = z
  .strictObject({
    ...contentFields,
    category: categorySchema.default("other").describe("Its one category; `other` when left out."),
    fileIds: uploadedFileIdsSchema,
  })
  .describe("A document to add, private until its owner shares it.");
export type NewDocument = z.input<typeof newDocumentSchema>;

const documentEditSchema = z
  .strictObject({
    title: documentTitleSchema,
    category: categorySchema.describe("Its one category."),
    note: documentNoteSchema,
    expiresOn: expiresOnSchema,
    fileIds: z
      .array(documentFileIdSchema)
      .describe(
        "1 to 10 distinct files in the order they show: each a file the document has now, or one of the caller's finished uploads by its `Upload-File-Id`. A file left out is deleted for good.",
      ),
    baseVersion: baseVersionSchema,
  })
  .describe("The document's whole content, and the version the edit started from.");
export type DocumentEdit = z.input<typeof documentEditSchema>;

const documentRenewalSchema = z
  .strictObject({
    expiresOn: z.iso
      .date()
      .describe("The new date, later than the current one; any when the document has none."),
    fileIds: uploadedFileIdsSchema,
    baseVersion: baseVersionSchema,
  })
  .describe("The date and files that replace the current ones, which its history keeps.");
export type DocumentRenewal = z.input<typeof documentRenewalSchema>;

const documentSharingChangeSchema = z
  .strictObject({
    sharing: sharingSchema.describe("Who sees the document besides its owner from now."),
    chosenMemberIds: z
      .array(memberIdSchema)
      .default([])
      .describe(
        "The members chosen, one at least, with `chosen` and never otherwise: each with view or edit on Documents or chosen already, and never the owner.",
      ),
  })
  .describe("Who sees the document from now.");
export type DocumentSharingChange = z.input<typeof documentSharingChangeSchema>;

const documentRemindersChangeSchema = z
  .strictObject({
    reminders: z
      .array(reminderChoiceSchema)
      .describe("How long before its date it reminds: up to 5 distinct choices, or none."),
    remindedMemberIds: z
      .array(memberIdSchema)
      .describe(
        "The members reminded besides its owner: each one who can see the document or is picked already, and never the owner.",
      ),
  })
  .describe("When the document reminds from now, and whom besides its owner.");
export type DocumentRemindersChange = z.input<typeof documentRemindersChangeSchema>;

const documentParams = z.strictObject({ documentId: documentIdSchema });
const fileParams = z.strictObject({ fileId: documentFileIdSchema });

const NOT_FOUND_DESCRIPTION =
  "A document the caller may not see (Parents and admins included) is `not-found`, as an unknown one is.";
const FILES_REFUSED_DESCRIPTION =
  "A refused file is `validation-failed` with 422: `file-count-not-allowed`, `duplicate-file`, `file-not-usable`, or `file-type-not-supported` followed by the file's id. When the server stays busy with other photos it answers `busy` with `Retry-After`; nothing is saved then, and the uploads can be used again.";
const CHANGED_SINCE_DESCRIPTION =
  "One edited or renewed since `baseVersion` is `document-changed-since`, whose `reasons` hold the version it is now.";
const COPY_NOT_FOUND_DESCRIPTION =
  "A file of a document the caller may not see (Parents and admins included), unknown, or a PDF is `not-found`.";

/** The Documents module's routes (docs/documents/api.md). */
export const documentsRoutes = {
  listDocuments: defineRoute({
    method: "get",
    path: "/api/v1/documents",
    operationId: "listDocuments",
    description:
      "Lists the documents the caller sees by what expires next: those still valid or expired within the last month, the earliest date first; those with no date, by title; then those that expired longer ago, the latest date first. Today is the day in the caller's time zone.",
    module: DOCUMENTS_MODULE_KEY,
    access: "view",
    request: {
      query: z.strictObject({
        query: searchQuerySchema
          .optional()
          .describe(
            "What to find, 1 to 100 characters once trimmed: each word is the start of a word of the title, the category's name in the caller's language or the note, without case or accents. One with no letter or digit finds nothing.",
          ),
        category: categorySchema.optional().describe("Only the documents of this category."),
      }),
    },
    responses: {
      200: z
        .strictObject({
          documents: z.array(documentSummarySchema).describe("The documents, in the list's order."),
        })
        .describe("The documents the caller sees."),
    },
  }),
  listDocumentsExpiringSoon: defineRoute({
    method: "get",
    path: "/api/v1/documents/expiring-soon",
    operationId: "listDocumentsExpiringSoon",
    description:
      "Lists the documents the caller sees that expire within a month, today included, or expired within the last month, the earliest date first: at most 5, with how many there are in all. Today is the day in the caller's time zone.",
    module: DOCUMENTS_MODULE_KEY,
    access: "view",
    responses: {
      200: z
        .strictObject({
          documents: z
            .array(documentSummarySchema)
            .describe("The first 5, the earliest date first."),
          total: z.int().min(0).describe("How many there are in all."),
        })
        .describe("The caller's documents that expire soon or expired lately."),
    },
  }),
  listDocumentMembers: defineRoute({
    method: "get",
    path: "/api/v1/documents/members",
    operationId: "listDocumentMembers",
    description:
      "Lists the members with view or edit on Documents: whom an owner can choose to see a document, and which of the members chosen or reminded can see it now.",
    module: DOCUMENTS_MODULE_KEY,
    access: "view",
    responses: {
      200: z
        .strictObject({
          members: z.array(documentMemberSchema).describe("The members, by display name."),
        })
        .describe("The members who can use Documents."),
    },
  }),
  getDocument: defineRoute({
    method: "get",
    path: "/api/v1/documents/:documentId",
    operationId: "getDocument",
    description: `Reads one document with its files, who sees it, who is reminded and its history. ${NOT_FOUND_DESCRIPTION}`,
    module: DOCUMENTS_MODULE_KEY,
    access: "view",
    request: { params: documentParams },
    responses: { 200: documentSchema },
  }),
  addDocument: defineRoute({
    method: "post",
    path: "/api/v1/documents",
    operationId: "addDocument",
    description: `Adds a document of the caller's from their finished uploads; only they see it until they share it. ${FILES_REFUSED_DESCRIPTION}`,
    module: DOCUMENTS_MODULE_KEY,
    access: "edit",
    request: { body: newDocumentSchema },
    responses: { 201: documentSchema },
  }),
  saveDocument: defineRoute({
    method: "put",
    path: "/api/v1/documents/:documentId",
    operationId: "saveDocument",
    description: `Saves the document's title, category, note, date and files; it makes no earlier version. ${CHANGED_SINCE_DESCRIPTION} ${FILES_REFUSED_DESCRIPTION} ${NOT_FOUND_DESCRIPTION}`,
    module: DOCUMENTS_MODULE_KEY,
    access: "edit",
    request: { params: documentParams, body: documentEditSchema },
    responses: { 200: documentSchema },
  }),
  renewDocument: defineRoute({
    method: "post",
    path: "/api/v1/documents/:documentId/renewals",
    operationId: "renewDocument",
    description: `Replaces the document's date and files, and keeps the old ones in its history. A date not later than the current one is \`validation-failed\` with 422 and \`renewal-date-not-later\`. ${CHANGED_SINCE_DESCRIPTION} ${FILES_REFUSED_DESCRIPTION} ${NOT_FOUND_DESCRIPTION}`,
    module: DOCUMENTS_MODULE_KEY,
    access: "edit",
    request: { params: documentParams, body: documentRenewalSchema },
    responses: { 201: documentSchema },
  }),
  shareDocument: defineRoute({
    method: "put",
    path: "/api/v1/documents/:documentId/sharing",
    operationId: "shareDocument",
    description: `Changes who sees the document: its owner alone, the whole family, or the members chosen. Members who lose sight of it lose its files and history at once, and no longer are picked to be reminded. Its owner only, or any member with edit who sees it once the owner is removed; anyone else who sees it is \`forbidden\`. Refused with 422 as \`validation-failed\`: \`members-not-chosen\` for \`chosen\` with nobody, or members with another choice; \`member-not-allowed\` for one who can't be chosen; \`no-owner\` for making a removed member's document private. ${NOT_FOUND_DESCRIPTION}`,
    module: DOCUMENTS_MODULE_KEY,
    access: "edit",
    request: { params: documentParams, body: documentSharingChangeSchema },
    responses: { 200: documentSchema },
  }),
  changeDocumentReminders: defineRoute({
    method: "put",
    path: "/api/v1/documents/:documentId/reminders",
    operationId: "changeDocumentReminders",
    description: `Changes when the document reminds, at 08:00 in the time zone of each member reminded, and whom besides its owner. Its owner only, or any member with edit who sees it once the owner is removed; anyone else who sees it is \`forbidden\`. Refused with 422 as \`validation-failed\`: \`reminder-choices-not-allowed\` for more than 5 choices or one given twice; \`member-not-allowed\` for the owner, or a member who can't see the document. ${NOT_FOUND_DESCRIPTION}`,
    module: DOCUMENTS_MODULE_KEY,
    access: "edit",
    request: { params: documentParams, body: documentRemindersChangeSchema },
    responses: { 200: documentSchema },
  }),
  deleteDocument: defineRoute({
    method: "delete",
    path: "/api/v1/documents/:documentId",
    operationId: "deleteDocument",
    description: `Deletes the document with its history and files, for good. Its owner, a Parent or an admin who sees it, or any member with edit who sees it once the owner is removed; anyone else who sees it is \`forbidden\`. ${NOT_FOUND_DESCRIPTION}`,
    module: DOCUMENTS_MODULE_KEY,
    access: "edit",
    request: { params: documentParams },
    responses: { 204: noContent("The document is deleted.") },
  }),
  downloadFile: defineRoute({
    method: "get",
    path: "/api/v1/documents/files/:fileId",
    operationId: "downloadDocumentFile",
    description: `Streams a document's file, a current or an earlier version's, inline, as the server found out itself that it is a photo or a PDF. ${STORED_FILE_DOWNLOAD_DESCRIPTION} A file of a document the caller may not see (Parents and admins included), or unknown is \`not-found\`.`,
    module: DOCUMENTS_MODULE_KEY,
    access: "view",
    request: { params: fileParams, headers: storedFileRequestHeaders },
    ...storedFileResponses(
      "`inline`, with the file's name as `filename` and RFC 5987 `filename*`.",
    ),
  }),
  downloadFileThumbnail: defineRoute({
    method: "get",
    path: "/api/v1/documents/files/:fileId/thumbnail",
    operationId: "downloadDocumentFileThumbnail",
    description: `Streams the WebP thumbnail the server made of a photo, at most 400 px on its long side, inline. ${STORED_FILE_DOWNLOAD_DESCRIPTION} ${COPY_NOT_FOUND_DESCRIPTION}`,
    module: DOCUMENTS_MODULE_KEY,
    access: "view",
    request: { params: fileParams, headers: storedFileRequestHeaders },
    ...storedFileResponses("Always `inline`, as the copy is a WebP the server made."),
  }),
  downloadFileDisplay: defineRoute({
    method: "get",
    path: "/api/v1/documents/files/:fileId/display",
    operationId: "downloadDocumentFileDisplay",
    description: `Streams the WebP display copy the server made of a photo, at most 1600 px on its long side, inline. ${STORED_FILE_DOWNLOAD_DESCRIPTION} ${COPY_NOT_FOUND_DESCRIPTION}`,
    module: DOCUMENTS_MODULE_KEY,
    access: "view",
    request: { params: fileParams, headers: storedFileRequestHeaders },
    ...storedFileResponses("Always `inline`, as the copy is a WebP the server made."),
  }),
} as const;
