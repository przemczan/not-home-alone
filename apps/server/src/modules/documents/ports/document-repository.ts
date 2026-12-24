import type { Document, DocumentFile, DocumentSharing, EarlierPeriod } from "../domain/document.ts";
import type { DocumentReminders } from "../domain/reminders.ts";

/** A document as the list and the search read it: its current date, and how many files it has. */
export interface ListedDocument extends Omit<Document, "current"> {
  readonly expiresOn: string | null;
  readonly fileCount: number;
}

/** A current or earlier file, with what decides who may see it. */
export interface FileOfDocument {
  readonly file: DocumentFile;
  readonly document: Pick<Document, "ownerId" | "sharing">;
}

/** One member's files in Documents, those of earlier versions and the photos' copies included. */
export interface AddedFilesUse {
  readonly memberId: string;
  readonly bytes: number;
  readonly fileCount: number;
}

/**
 * The family's documents. It answers every document whoever asks: the caller applies the rule of
 * who sees one (domain/access.ts). Each deletion answers the stored files, copies included, whose
 * rows it deleted, for the caller to remove.
 */
export interface DocumentRepository {
  list(familyId: string): readonly ListedDocument[];
  find(familyId: string, documentId: string): Document | undefined;
  /** The document, when it is of the member's family. */
  findForMember(memberId: string, documentId: string): Document | undefined;
  /** The document's earlier versions, the newest first. */
  history(familyId: string, documentId: string): readonly EarlierPeriod[];
  findFile(familyId: string, fileId: string): FileOfDocument | undefined;

  add(document: Document): void;
  /** Saves the document's content, version, current date and files; answers the files it lost. */
  save(document: Document): readonly string[];
  /** Closes the current period, and opens the document's `current` in its place. */
  renew(document: Document, renewal: Pick<EarlierPeriod, "renewedBy" | "renewedAt">): void;
  changeSharing(familyId: string, documentId: string, sharing: DocumentSharing): void;
  changeReminders(familyId: string, documentId: string, reminders: DocumentReminders): void;
  delete(familyId: string, documentId: string): readonly string[];
  deleteAll(familyId: string): readonly string[];

  /** Whether the stored file is a document's, current or earlier, or a copy of one. */
  holdsFile(familyId: string, storedFileId: string): boolean;
  storageUse(familyId: string): readonly AddedFilesUse[];
}
