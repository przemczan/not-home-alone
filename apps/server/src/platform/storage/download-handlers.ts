import { filesRoutes, problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../http/problems.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import { sendStoredFile } from "../http/send-stored-file.ts";
import type { FileStorage } from "./file-storage.ts";

/**
 * The handler of the download route: any member of the file's family may read it. Finer rules,
 * such as who may see a chat's files, come with the first module that uses files (chat, part 8).
 */
export function createDownloadHandlers(files: FileStorage): RouteHandlers {
  return handle(filesRoutes.download, async ({ params }, context, { request, reply }) => {
    const file = files.getFile(context.familyId, params.fileId);
    // Another family's file is as unknown as a missing one, so its existence doesn't leak.
    if (file === undefined) throw new HttpProblem(404, problemTypes.notFound);
    return sendStoredFile(request, reply, file, async (range) =>
      files.openRead(context.familyId, file.id, range),
    );
  });
}
