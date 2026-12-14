import type { ChecklistItem } from "./checklist-item.ts";
import type { Note } from "./note.ts";

/**
 * docs/notes/spec.md, Version history (docs/notes/decisions/0004-version-history.md). The contracts
 * hold the same number for the API; the domain keeps its own, as it imports nothing from them.
 */
export const NOTE_VERSIONS_KEPT = 20;
/** A member's saves within this long of their version's first save update that version. */
export const VERSION_FOLD_MS = 10 * 60 * 1000;

/** A checklist item as a version holds it; the tick is kept so the version shows as it was. */
export interface VersionChecklistItem {
  readonly id: string;
  readonly text: string;
  readonly indent: number;
  readonly position: number;
  readonly ticked: boolean;
}

/** The content of a note at one moment: its title, text and checklist items in order. */
export interface NoteSnapshot {
  readonly title: string;
  readonly text: string;
  readonly checklistItems: readonly VersionChecklistItem[];
}

/** `save` for a change to the note's content, `restore` for an earlier version brought back. */
export type NoteVersionKind = "save" | "restore";

/** One version in a note's history, as its list shows it: without its text and checklist. */
export interface NoteVersionEntry {
  readonly id: string;
  readonly familyId: string;
  readonly noteId: string;
  /** Per note, the highest so far + 1; never reused once older versions are dropped. */
  readonly number: number;
  readonly title: string;
  /** Keeps a removed member's id (docs/modules/decisions/0012-removed-member-handler.md). */
  readonly savedBy: string;
  /** When the version was first saved; the 10 minutes of folding run from here. */
  readonly firstSavedAt: Date;
  /** When the version was saved last; later than `firstSavedAt` once saves folded into it. */
  readonly savedAt: Date;
  readonly kind: NoteVersionKind;
  /** The number of the version a restore brought back; null for a save. */
  readonly restoredFromNumber: number | null;
}

/** A version of a note, whole. */
export interface NoteVersion extends NoteVersionEntry, NoteSnapshot {}

/** What a change to a note's content does to its history. */
export type RecordedVersion =
  | { readonly change: "none" }
  | { readonly change: "folded"; readonly version: NoteVersion }
  | { readonly change: "added"; readonly version: NoteVersion };

/** Who saved what, when, as a new version needs it. */
export interface VersionDetails {
  /** The id the version takes when it is a new one. */
  readonly id: string;
  readonly by: string;
  readonly at: Date;
}

/** The note's content as it is now, its checklist items in their order, each with its tick. */
export function snapshotOf(note: Note, items: readonly ChecklistItem[]): NoteSnapshot {
  return {
    title: note.title,
    text: note.text,
    checklistItems: items
      .toSorted((first, second) => first.position - second.position)
      .map((item) => ({
        id: item.id,
        text: item.text,
        indent: item.indent,
        position: item.position,
        ticked: item.ticked !== null,
      })),
  };
}

/**
 * Whether `snapshot` holds other content than `latest`: its title, its text, or its items' texts,
 * order and indents. Ticks are no content (docs/notes/decisions/0004-version-history.md).
 */
export function contentChanged(latest: NoteSnapshot | undefined, snapshot: NoteSnapshot): boolean {
  if (latest === undefined) return true;
  if (latest.title !== snapshot.title || latest.text !== snapshot.text) return true;
  if (latest.checklistItems.length !== snapshot.checklistItems.length) return true;
  return latest.checklistItems.some((item, index) => {
    const other = snapshot.checklistItems[index];
    return (
      other === undefined ||
      item.id !== other.id ||
      item.text !== other.text ||
      item.indent !== other.indent
    );
  });
}

/**
 * Whether a save by `by` at `at` updates `latest` rather than adding a version: `latest` is a save
 * by the same member, first saved less than 10 minutes ago. The 10 minutes run from the version's
 * first save, so a long editing session still leaves a version every 10 minutes.
 */
export function foldsInto(latest: NoteVersionEntry | undefined, by: string, at: Date): boolean {
  if (latest?.kind !== "save" || latest.savedBy !== by) return false;
  return at.getTime() - latest.firstSavedAt.getTime() < VERSION_FOLD_MS;
}

/**
 * What a change to the note's content, leaving it as `snapshot`, does to its history: nothing when
 * the content is the latest version's, the latest version updated when the save folds into it,
 * else a new version.
 */
export function recordedSave(
  latest: NoteVersion | undefined,
  noteOf: { readonly familyId: string; readonly noteId: string },
  snapshot: NoteSnapshot,
  details: VersionDetails,
): RecordedVersion {
  if (!contentChanged(latest, snapshot)) return { change: "none" };
  if (latest !== undefined && foldsInto(latest, details.by, details.at)) {
    return { change: "folded", version: { ...latest, ...snapshot, savedAt: details.at } };
  }
  return {
    change: "added",
    version: {
      id: details.id,
      ...noteOf,
      number: nextNumber(latest),
      ...snapshot,
      savedBy: details.by,
      firstSavedAt: details.at,
      savedAt: details.at,
      kind: "save",
      restoredFromNumber: null,
    },
  };
}

/** The version a restore of `restored` adds; nothing ever folds into it. */
export function restoreVersion(
  latest: NoteVersionEntry | undefined,
  restored: NoteVersion,
  details: VersionDetails,
): NoteVersion {
  return {
    id: details.id,
    familyId: restored.familyId,
    noteId: restored.noteId,
    number: nextNumber(latest),
    title: restored.title,
    text: restored.text,
    checklistItems: restored.checklistItems,
    savedBy: details.by,
    firstSavedAt: details.at,
    savedAt: details.at,
    kind: "restore",
    restoredFromNumber: restored.number,
  };
}

/**
 * The note with the version's title and text, restored by `by` at `at`, one version higher. A
 * restore takes no base version: it is a deliberate overwrite, the version it replaces stays in the
 * history, and the higher version makes any save started earlier `NoteSavedSince`.
 */
export function restoredNote(note: Note, version: NoteSnapshot, by: string, at: Date): Note {
  return {
    ...note,
    title: version.title,
    text: version.text,
    updatedAt: at,
    updatedBy: by,
    version: note.version + 1,
  };
}

/**
 * The note's checklist as the version holds it, by `by` at `at`. An item still on the checklist
 * keeps its current tick; an item that comes back takes the tick it had in the version, so a
 * restore never unticks a list. Ids stay, so open checklists keep their items.
 */
export function restoredChecklist(
  current: readonly ChecklistItem[],
  version: NoteVersion,
  by: string,
  at: Date,
): ChecklistItem[] {
  const currentById = new Map(current.map((item) => [item.id, item]));
  return version.checklistItems.map((item, position) => {
    const existing = currentById.get(item.id);
    return {
      id: item.id,
      familyId: version.familyId,
      noteId: version.noteId,
      text: item.text,
      indent: item.indent,
      position,
      ticked: existing === undefined ? (item.ticked ? { by, at } : null) : existing.ticked,
      addedBy: existing?.addedBy ?? by,
      addedAt: existing?.addedAt ?? at,
      updatedBy: by,
      updatedAt: at,
    };
  });
}

/**
 * The lowest number kept once the version numbered `latestNumber` is in: the newest 20. Numbers
 * run one by one and only the oldest are ever dropped, so the newest 20 are the last 20 numbers.
 */
export function firstKeptNumber(latestNumber: number): number {
  return Math.max(1, latestNumber - NOTE_VERSIONS_KEPT + 1);
}

function nextNumber(latest: NoteVersionEntry | undefined): number {
  return (latest?.number ?? 0) + 1;
}
