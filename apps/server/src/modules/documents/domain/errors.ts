/** Every error the rules of Documents raise, which its HTTP adapter answers as a problem. */
export abstract class DocumentsError extends Error {}

/** The document is unknown, or one the caller may not see, a Parent and an admin included. */
export class DocumentNotFound extends DocumentsError {
  constructor() {
    super("No document you see has this id.");
  }
}

/** The file is unknown, has no such copy, or is of a document the caller may not see. */
export class DocumentFileNotFound extends DocumentsError {
  constructor() {
    super("No file you see has this id.");
  }
}

/** The caller sees the document but may not do this to it. */
export class DocumentActionRefused extends DocumentsError {}

/** The document was edited or renewed since the version the caller started from. */
export class DocumentChangedSince extends DocumentsError {
  readonly currentVersion: number;

  constructor(currentVersion: number) {
    super("The document was edited or renewed since you opened it.");
    this.currentVersion = currentVersion;
  }
}

/** Why a change is refused, as a `validation-failed` problem's reason. */
export type DocumentRefusal =
  | "file-count-not-allowed"
  | "duplicate-file"
  | "file-not-usable"
  | "renewal-date-not-later"
  | "members-not-chosen"
  | "member-not-allowed"
  | "reminder-choices-not-allowed"
  | "no-owner";

/** What the caller sent breaks a rule; `reason` says which. */
export class InvalidDocument extends DocumentsError {
  readonly reason: DocumentRefusal;

  constructor(reason: DocumentRefusal, message: string) {
    super(message);
    this.reason = reason;
  }
}

/** An upload is no photo or PDF the server can read (docs/documents/decisions/0004-photos-and-pdfs.md). */
export class FileTypeNotSupported extends DocumentsError {
  /** The upload, so the form names the file. */
  readonly fileId: string;

  constructor(fileId: string) {
    super("This file isn't a photo or PDF the server can read.");
    this.fileId = fileId;
  }
}

/** An upload isn't the caller's own finished, unclaimed one, nor a file the document has now. */
export function fileNotUsable(): InvalidDocument {
  return new InvalidDocument(
    "file-not-usable",
    "A file isn't one of your finished uploads, or was used already.",
  );
}
