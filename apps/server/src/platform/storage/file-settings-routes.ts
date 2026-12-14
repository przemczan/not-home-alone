import {
  fileSettingsRoutes,
  type FileSettings as FileSettingsAnswer,
} from "@nothomealone/contracts";
import type { AuditLog } from "../audit/audit-log.ts";
import type { Db } from "../database/open.ts";
import { recordSettingsChange } from "../audit/settings-changes.ts";
import type { RequestContext } from "../http/request-context.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { ModuleRegistry } from "../modules/module-registry.ts";
import type { FileSettings } from "./file-settings.ts";
import type { FreeSpace } from "./free-space.ts";
import { readStorageUse } from "./storage-use.ts";

export interface FileSettingsHandlersDependencies {
  readonly fileSettings: FileSettings;
  readonly freeSpace: FreeSpace;
  /** Where each change is recorded. */
  readonly auditLog: Pick<AuditLog, "record">;
  /** The modules asked for their storage use, on or off. */
  readonly registry: Pick<ModuleRegistry, "all">;
  readonly db: Db;
}

/**
 * The handlers of the admin's file settings routes, and of the modules' storage use beside them. A
 * change applies to the next upload with no further work, as uploads read
 * {@link FileSettings.current} each time.
 */
export function createFileSettingsHandlers(
  dependencies: FileSettingsHandlersDependencies,
): RouteHandlers {
  const { fileSettings, freeSpace, auditLog, registry, db } = dependencies;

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
      const before = fileSettings.current();
      const after = fileSettings.change(body, context.caller.memberId);
      recordSettingsChange(auditLog, context, { setting: "files", before, after });
      return { status: 200, body: await answer(context) };
    }),
    ...handle(fileSettingsRoutes.getStorageUse, async (_input, context) => ({
      status: 200,
      body: readStorageUse({ registry, db, familyId: context.familyId }),
    })),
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
