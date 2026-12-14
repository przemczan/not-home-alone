import type { Note } from "./note.ts";

/**
 * Where one member keeps a note in their own notebook: their folder, pin and archive, which no
 * other member sees (docs/notes/decisions/0002-own-folders-pins-and-archive.md). A note the member
 * never filed is `unfiled`.
 */
export interface Filing {
  /** The member's own folder; null for No folder. */
  readonly folderId: string | null;
  /** When the member pinned the note; null while it isn't pinned. Never set while archived. */
  readonly pinnedAt: Date | null;
  /** When the member archived the note; null while it isn't archived. */
  readonly archivedAt: Date | null;
}

/** A note the member never filed: in No folder, not pinned, not archived. */
export const unfiled: Filing = { folderId: null, pinnedAt: null, archivedAt: null };

/** The note filed in the member's own folder, or in No folder (null); its pin and archive stay. */
export function filedIn(filing: Filing, folderId: string | null): Filing {
  return { ...filing, folderId };
}

/**
 * The note pinned. Pinning a pinned note keeps when it was pinned, so its place among the pinned
 * stays; pinning an archived note brings it back from the Archive, as an archived note is never
 * pinned.
 */
export function pinned(filing: Filing, at: Date): Filing {
  return { ...filing, pinnedAt: filing.pinnedAt ?? at, archivedAt: null };
}

export function unpinned(filing: Filing): Filing {
  return { ...filing, pinnedAt: null };
}

/** The note archived, and so unpinned: an archived note shows only in the Archive. */
export function archived(filing: Filing, at: Date): Filing {
  return { ...filing, pinnedAt: null, archivedAt: filing.archivedAt ?? at };
}

export function unarchived(filing: Filing): Filing {
  return { ...filing, archivedAt: null };
}

/** A note with the member's own filing of it, as that member sees it. */
export interface FiledNote<Item = Note> {
  readonly note: Item;
  readonly filing: Filing;
}
