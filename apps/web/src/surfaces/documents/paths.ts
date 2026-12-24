import { DOCUMENTS_MODULE_KEY } from "@nothomealone/contracts";

// Plain strings: the router's types know the platform's routes alone (src/router.tsx), so a
// surface's own paths can't be checked at build time anyway.

/** The documents, by what expires next. */
export const documentsPath: string = `/${DOCUMENTS_MODULE_KEY}`;

/** The screen that adds a document. */
export const newDocumentPath: string = `${documentsPath}/new`;

/** One document's screen. */
export function documentPath(documentId: string): string {
  return `${documentsPath}/${encodeURIComponent(documentId)}`;
}
