import { defineLiveEvent, type LiveEventPayload } from "../live-updates/events.ts";
import { documentIdSchema } from "./routes.ts";

const documentFields = { documentId: documentIdSchema };

/** A document was added; only its owner hears it, as a new document is private. */
export const documentCreatedEvent = defineLiveEvent("documents.document-created", documentFields);

/** A document was edited or renewed, or who sees it changed; those who saw it and still do hear it. */
export const documentChangedEvent = defineLiveEvent("documents.document-changed", documentFields);

/** A change of who sees the document shows it to the members who hear this. */
export const documentShownEvent = defineLiveEvent("documents.document-shown", documentFields);

/** A change of who sees the document hides it, its files and history from the members who hear this. */
export const documentHiddenEvent = defineLiveEvent("documents.document-hidden", documentFields);

/** A document was deleted, for good; everyone who saw it hears it. */
export const documentDeletedEvent = defineLiveEvent("documents.document-deleted", documentFields);

/** Every live event of Documents; they carry the document's id only. */
export const documentsEvents = [
  documentCreatedEvent,
  documentChangedEvent,
  documentShownEvent,
  documentHiddenEvent,
  documentDeletedEvent,
] as const;

export type DocumentsLiveEvent = LiveEventPayload<(typeof documentsEvents)[number]>;
