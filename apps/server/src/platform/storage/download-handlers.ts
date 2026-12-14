import { filesRoutes, problemTypes } from "@nothomealone/contracts";
import type { Db } from "../database/open.ts";
import { HttpProblem } from "../http/problems.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import { sendStoredFile } from "../http/send-stored-file.ts";
import type { ModuleRegistry } from "../modules/module-registry.ts";
import type { FileStorage } from "./file-storage.ts";

export interface DownloadHandlersDependencies {
  readonly files: FileStorage;
  /** Every registered module, on or off: a module's files stay its own while it is off. */
  readonly registry: Pick<ModuleRegistry, "all">;
  readonly db: Db;
}

/**
 * The handler of the generic download route, which serves the platform's own files, such as
 * avatars, to any member of the file's family. A file a module owns is served only by the module's
 * own route, which knows who may see it (a chat's files go only to the conversation's members), so
 * here it is as unknown as a missing one.
 */
export function createDownloadHandlers(dependencies: DownloadHandlersDependencies): RouteHandlers {
  const { files, registry, db } = dependencies;
  const ownedByModule = (familyId: string, fileId: string): boolean =>
    registry.all().some((module) => module.files?.owns({ tx: db, familyId }, fileId) === true);

  return handle(filesRoutes.download, async ({ params }, context, { request, reply }) => {
    const file = files.getFile(context.familyId, params.fileId);
    // Another family's file is as unknown as a missing one, so its existence doesn't leak.
    if (file === undefined || ownedByModule(context.familyId, file.id)) {
      throw new HttpProblem(404, problemTypes.notFound);
    }
    return sendStoredFile(request, reply, file, async (range) =>
      files.openRead(context.familyId, file.id, range),
    );
  });
}
