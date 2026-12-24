/** The apps' path that opens the document. */
export function documentPath(documentId: string): string {
  return `/documents/${documentId}`;
}
