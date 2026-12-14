import { FolderNotFound, InvalidFolder } from "./errors.ts";
import { isNoteColour, type NoteColour } from "./note.ts";

/** docs/notes/spec.md, Folders, pins and archive: a folder's name, trimmed. */
export const FOLDER_NAME_MAX_LENGTH = 40;

/**
 * One member's own folder, which no other member sees
 * (docs/notes/decisions/0002-own-folders-pins-and-archive.md).
 */
export interface Folder {
  readonly id: string;
  readonly familyId: string;
  /** The member whose folder it is; only they see and change it. */
  readonly memberId: string;
  /** Trimmed, 1 to 40 characters; names may repeat. */
  readonly name: string;
  /** A folder always has a colour. */
  readonly colour: NoteColour;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** A folder as the folder bar shows it, with how many of the member's notes are in it. */
export interface FolderSummary extends Folder {
  /** The notes the member sees in the folder, not counting archived ones. */
  readonly noteCount: number;
}

/** A folder's name and colour, as a member writes them. */
export interface FolderDetails {
  readonly name: string;
  readonly colour: string;
}

/** A new folder of the member's own, its details checked against the rules. */
export function newFolder(details: {
  readonly id: string;
  readonly familyId: string;
  readonly memberId: string;
  readonly details: FolderDetails;
  readonly at: Date;
}): Folder {
  return {
    id: details.id,
    familyId: details.familyId,
    memberId: details.memberId,
    ...checkedDetails(details.details),
    createdAt: details.at,
    updatedAt: details.at,
  };
}

/** The folder renamed and recoloured. */
export function changed(folder: Folder, details: FolderDetails, at: Date): Folder {
  return { ...folder, ...checkedDetails(details), updatedAt: at };
}

/**
 * The folder, when it is the member's own: the one gate of every use of a folder by id. Another
 * member's folder is not found, as is one that doesn't exist.
 */
export function ownFolder(folder: Folder | undefined, memberId: string): Folder {
  if (folder === undefined || folder.memberId !== memberId) throw new FolderNotFound();
  return folder;
}

function checkedDetails(details: FolderDetails): { name: string; colour: NoteColour } {
  const name = details.name.trim();
  if (name === "" || name.length > FOLDER_NAME_MAX_LENGTH) {
    throw new InvalidFolder(
      `A folder's name has 1 to ${String(FOLDER_NAME_MAX_LENGTH)} characters.`,
    );
  }
  if (!isNoteColour(details.colour)) {
    throw new InvalidFolder("A folder's colour is one of the member colours.");
  }
  return { name, colour: details.colour };
}
