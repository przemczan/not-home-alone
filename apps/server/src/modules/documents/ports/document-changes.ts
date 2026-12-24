/** Tells open screens what changed, once it committed (docs/documents/api.md, Live events). */
export interface DocumentChanges {
  documentCreated(documentId: string, memberIds: readonly string[]): void;
  /** To those who saw the document before the change and still do. */
  documentChanged(documentId: string, memberIds: readonly string[]): void;
  /** To those a change of who sees it shows it to. */
  documentShown(documentId: string, memberIds: readonly string[]): void;
  /** To those a change of who sees it hides it from. */
  documentHidden(documentId: string, memberIds: readonly string[]): void;
  documentDeleted(documentId: string, memberIds: readonly string[]): void;
}
