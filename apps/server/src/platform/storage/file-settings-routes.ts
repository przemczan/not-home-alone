import {
  fileSettingsRoutes,
  type FileSettings as FileSettingsAnswer,
} from "@nothomealone/contracts";
import type { RequestContext } from "../http/request-context.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { FileSettings } from "./file-settings.ts";
import type { FreeSpace } from "./free-space.ts";

export interface FileSettingsHandlersDependencies {
  readonly fileSettings: FileSettings;
  readonly freeSpace: FreeSpace;
}

/**
 * The handlers of the admin's file settings routes. A change applies to the next upload with no
 * further work, as uploads read {@link FileSettings.current} each time.
 */
export function createFileSettingsHandlers(
  dependencies: FileSettingsHandlersDependencies,
): RouteHandlers {
  const { fileSettings, freeSpace } = dependencies;

  const answer = async (context: RequestContext): Promise<FileSettingsAnswer> => ({
    ...fileSettings.current(),
    freeSpaceBytes: await freeSpaceBytes(freeSpace, context),
  });

  return {
    ...handle(fileSettingsRoutes.getFileSettings, async (_input, context) => ({
      status: 200,
      body: await answer(context),
    })),
    ...handle(fileSettingsRoutes.changeFileSettings, async ({ body }, context) => {
      if (context.caller === null) throw new Error("An admin route ran without a caller");
      fileSettings.change(body, context.caller.memberId);
      return { status: 200, body: await answer(context) };
    }),
  };
}

/** The volume's free space, or null when it can't be read, so the settings still load. */
async function freeSpaceBytes(
  freeSpace: FreeSpace,
  context: RequestContext,
): Promise<number | null> {
  try {
    return await freeSpace.availableBytes();
  } catch (error) {
    context.log.warn({ err: error }, "Couldn't read the data volume's free space");
    return null;
  }
}
