import type { Folder, FolderSummary } from "../domain/folder.ts";

/** Members' own folders; every call names the family, and an id of another family is never found. */
export interface FolderRepository {
  /** The member's own folders by name, each with its count of notes the member sees in it. */
  listOf(familyId: string, memberId: string): FolderSummary[];
  /** The member's own folder with its count, or undefined for any other id. */
  findSummary(familyId: string, memberId: string, folderId: string): FolderSummary | undefined;
  /** Any folder of the family; whether it is the caller's own is the domain's rule. */
  find(familyId: string, folderId: string): Folder | undefined;
  add(folder: Folder): void;
  /** Saves the folder's name, colour and `updatedAt`. */
  update(folder: Folder): void;
  /** Deletes the folder; its filings move to No folder first, by `FilingRepository`. */
  delete(familyId: string, folderId: string): void;
}
