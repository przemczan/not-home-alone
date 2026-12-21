import {
  FOLDER_SUGGESTIONS_MAX,
  filesFolderRoutes,
  problemTypes,
  type FilesFolder,
} from "@nothomealone/contracts";
import type { AuditLog } from "../audit/audit-log.ts";
import { recordSettingsChange } from "../audit/settings-changes.ts";
import { HttpProblem } from "../http/problems.ts";
import type { RequestContext } from "../http/request-context.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import { FilesFolderRefusedError, type FilesFolders } from "./files-folder.ts";

export interface FilesFolderHandlersDependencies {
  readonly filesFolders: FilesFolders;
  /** Where each change is recorded. */
  readonly auditLog: Pick<AuditLog, "record">;
}

/**
 * The handlers of Settings › Files' files folder (docs/architecture/decisions/0008-file-storage.md):
 * the folder in use and the one chosen for the next start, and the folder suggestions its field
 * shows. A choice applies at the next start, which moves the files.
 */
export function createFilesFolderHandlers(
  dependencies: FilesFolderHandlersDependencies,
): RouteHandlers {
  const { filesFolders, auditLog } = dependencies;

  const recordChange = (context: RequestContext, before: FilesFolder, after: FilesFolder): void => {
    recordSettingsChange(auditLog, context, {
      setting: "files-folder",
      before: { folder: before.wanted ?? before.inUse },
      after: { folder: after.wanted ?? after.inUse },
    });
  };

  return {
    ...handle(filesFolderRoutes.getFilesFolder, async () => ({
      status: 200,
      body: await filesFolders.current(),
    })),
    ...handle(filesFolderRoutes.changeFilesFolder, async ({ body }, context) => {
      const before = await filesFolders.current();
      const after = await refusedAsProblem(() => filesFolders.choose(body.folder));
      recordChange(context, before, after);
      return { status: 200, body: after };
    }),
    ...handle(filesFolderRoutes.useDataFolder, async (_input, context) => {
      const before = await filesFolders.current();
      const after = await filesFolders.useDataFolder();
      recordChange(context, before, after);
      return { status: 200, body: after };
    }),
    ...handle(filesFolderRoutes.listFolderSuggestions, async ({ query }) => ({
      status: 200,
      body: await filesFolders.suggestions(query.path, FOLDER_SUGGESTIONS_MAX),
    })),
  };
}

async function refusedAsProblem(choose: () => Promise<FilesFolder>): Promise<FilesFolder> {
  try {
    return await choose();
  } catch (error) {
    if (error instanceof FilesFolderRefusedError) {
      throw new HttpProblem(422, problemTypes.filesFolderRefused, {
        detail: error.message,
        reasons: error.reasons,
      });
    }
    throw error;
  }
}
