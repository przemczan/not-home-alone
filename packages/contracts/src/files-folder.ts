import { z } from "zod";
import { installMethods } from "./backups.ts";
import { defineRoute } from "./route.ts";

/**
 * Why the folder the admin chose couldn't be used at the last start, so the files stayed where they
 * were (docs/architecture/decisions/0008-file-storage.md): it doesn't exist, its disk isn't
 * mounted, the server can't write it, it holds something else, its disk has too little room for the
 * files, or the move failed midway and the next start goes on with it.
 */
export const filesFolderProblems = [
  "missing",
  "not-mounted",
  "not-writable",
  "not-empty",
  "out-of-space",
  "move-failed",
] as const;
export type FilesFolderProblem = (typeof filesFolderProblems)[number];

/**
 * Why a folder is refused as the files folder, as a `files-folder-refused` problem's `reasons`: not
 * an absolute path, `/` itself, missing, behind a folder the server may not enter, not a folder,
 * reached through a symbolic link, inside the data folder (or holding it), inside the files folder
 * in use (or holding it), inside the backup target (or holding it), on the backup target's disk, or
 * holding something else.
 */
export const filesFolderRefusals = [
  "not-absolute",
  "root",
  "missing",
  "not-reachable",
  "not-a-folder",
  "symbolic-link",
  "inside-data-folder",
  "inside-files-folder",
  "inside-backup-target",
  "backup-target-disk",
  "not-empty",
] as const;
export type FilesFolderRefusal = (typeof filesFolderRefusals)[number];

/** The longest folder path taken, as Linux's PATH_MAX. */
export const FOLDER_PATH_MAX_LENGTH = 4096;
/** The most subfolder names one listing answers. */
export const FOLDER_SUGGESTIONS_MAX = 200;

const folderPathSchema = z.string().min(1).max(FOLDER_PATH_MAX_LENGTH);

export const filesFolderSchema = z
  .strictObject({
    inUse: z.string().describe("The files folder the server uses now, as an absolute path."),
    isDataFolder: z
      .boolean()
      .describe("Whether the folder in use is the data folder itself, the default."),
    wanted: z
      .string()
      .nullable()
      .describe("The folder the next start moves the files to; null when none is pending."),
    accessNeeded: z
      .boolean()
      .describe(
        "Whether the server can't write the wanted folder yet: the admin grants it access first, with the command or the Compose mount for the install method.",
      ),
    problem: z
      .enum(filesFolderProblems)
      .nullable()
      .describe(
        "Why the last start couldn't move the files to the wanted folder; null when it didn't try or nothing went wrong.",
      ),
    freeSpaceBytes: z
      .number()
      .int()
      .nonnegative()
      .nullable()
      .describe("The free space of the files folder's disk now, in bytes; null when unreadable."),
    installMethod: z
      .enum(installMethods)
      .describe("How the instance was installed, which says how to grant a folder access."),
  })
  .describe(
    "Where the uploaded files and their snapshots are kept, and the folder chosen for the next start.",
  );

export type FilesFolder = z.infer<typeof filesFolderSchema>;

export const filesFolderChangeSchema = z
  .strictObject({ folder: folderPathSchema.describe("An absolute path on the server.") })
  .describe("The folder to keep the files in from the next start.");

export type FilesFolderChange = z.infer<typeof filesFolderChangeSchema>;

export const folderSuggestionsSchema = z
  .strictObject({
    path: z.string().describe("The folder listed, as an absolute path ending in `/`."),
    folders: z
      .array(z.string())
      .max(FOLDER_SUGGESTIONS_MAX)
      .describe(
        "The names of its subfolders holding the part typed, sorted, those starting with it first; empty when it can't be read.",
      ),
    truncated: z.boolean().describe("Whether it has more subfolders than the list holds."),
  })
  .describe("The subfolders of a folder on the server, by name only.");

export type FolderSuggestions = z.infer<typeof folderSuggestionsSchema>;

/** The files folder and the folder suggestions its field shows (Settings › Files). */
export const filesFolderRoutes = {
  getFilesFolder: defineRoute({
    method: "get",
    path: "/api/v1/settings/files/folder",
    operationId: "getFilesFolder",
    description:
      "Answers the files folder in use, the one chosen for the next start and why the last start couldn't use it. Admins only.",
    access: "admin",
    responses: { 200: filesFolderSchema },
  }),
  changeFilesFolder: defineRoute({
    method: "put",
    path: "/api/v1/settings/files/folder",
    operationId: "changeFilesFolder",
    description:
      "Chooses the folder the next start moves the files and their snapshots to. A folder the server can't write yet is kept, with `accessNeeded`. Answers 422 `files-folder-refused` for one it can't use. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { body: filesFolderChangeSchema },
    responses: { 200: filesFolderSchema.describe("The files folder as it is now.") },
  }),
  useDataFolder: defineRoute({
    method: "delete",
    path: "/api/v1/settings/files/folder",
    operationId: "useDataFolder",
    description:
      "Moves the files back to the data folder at the next start, or cancels a pending move. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    responses: { 200: filesFolderSchema.describe("The files folder as it is now.") },
  }),
  listFolderSuggestions: defineRoute({
    method: "get",
    path: "/api/v1/settings/files/folder/suggestions",
    operationId: "listFolderSuggestions",
    description:
      "Answers the names of a folder's subfolders on the server, for the files folder field; never files or their contents. Admins only.",
    access: "admin",
    request: {
      query: z
        .strictObject({
          path: folderPathSchema.describe(
            "The folder to list, as an absolute path, then the part of a name being typed: only the subfolders holding it are answered, those starting with it first, and hidden ones only when it starts with a `.`.",
          ),
        })
        .describe("Which folder."),
    },
    responses: { 200: folderSuggestionsSchema },
  }),
} as const;
