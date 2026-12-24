import type { DocumentReminders } from "./reminders.ts";

/** docs/documents/spec.md, Categories: fixed, in the order the apps show them. */
export const DOCUMENT_CATEGORIES = [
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
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

/** docs/documents/spec.md, A document: how many files each period of a document has. */
export const DOCUMENT_FILES_MAX = 10;

/**
 * Who sees a document besides its owner (docs/documents/decisions/0001-private-until-shared.md).
 * `chosen` always names at least one member and never the owner.
 */
export type DocumentSharing =
  | { readonly kind: "private" }
  | { readonly kind: "family" }
  | { readonly kind: "chosen"; readonly memberIds: readonly string[] };

/** The WebP copies the server made of a photo, by their stored files' ids. */
export interface PhotoCopies {
  readonly thumbnailId: string;
  readonly displayId: string;
  /** The upright original's size in pixels. */
  readonly width: number;
  readonly height: number;
}

/** A photo or a PDF of a document; its id is the stored original's. */
export interface DocumentFile {
  readonly id: string;
  readonly name: string;
  /** What the server found the file to be, never what its uploader declared. */
  readonly mediaType: string;
  /** Bytes. */
  readonly size: number;
  readonly addedBy: string;
  /** Null for a PDF. */
  readonly copies: PhotoCopies | null;
}

/** A date the document has now, with its files; the last day it is valid, as `YYYY-MM-DD`. */
export interface DocumentPeriod {
  readonly id: string;
  readonly expiresOn: string | null;
  readonly files: readonly DocumentFile[];
}

/** An earlier version: a period a Renew replaced (docs/documents/decisions/0005-renew-keeps-history.md). */
export interface EarlierPeriod extends DocumentPeriod {
  readonly renewedBy: string;
  readonly renewedAt: Date;
}

export interface Document {
  readonly id: string;
  readonly familyId: string;
  /** The member who added it, kept once they are removed. */
  readonly ownerId: string;
  readonly title: string;
  readonly category: DocumentCategory;
  /** Plain text; empty when it has none. */
  readonly note: string;
  readonly sharing: DocumentSharing;
  readonly reminders: DocumentReminders;
  /** 1 when added, one higher with each edit or Renew; sharing and reminders leave it. */
  readonly version: number;
  readonly createdAt: Date;
  /** When it was last edited or renewed. */
  readonly updatedAt: Date;
  /** Who last edited or renewed it; null when it isn't known, as for one kept from before. */
  readonly updatedBy: string | null;
  readonly current: DocumentPeriod;
}
