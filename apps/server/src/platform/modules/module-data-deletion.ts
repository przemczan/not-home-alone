import type { Database } from "../database/open.ts";
import type { Logger } from "../logger.ts";
import type { NotificationsPlatform } from "../notifications/notifications-platform.ts";
import type { FileStorage } from "../storage/file-storage.ts";
import { runModulesAfterCommit } from "./after-commit.ts";
import type { MadeThroughRecord } from "./made-through.ts";
import type { DataRemoved } from "./module-definition.ts";
import type { ModuleRegistry } from "./module-registry.ts";

export interface ModuleDataDeletionDependencies {
  readonly registry: ModuleRegistry;
  readonly database: Database;
  readonly familyId: string;
  readonly files: FileStorage;
  readonly notifications: Pick<NotificationsPlatform, "deleteForModule">;
  readonly madeThrough: Pick<MadeThroughRecord, "deleteForModule">;
  readonly logger: Logger;
}

/**
 * Deletes every row of a module, which an admin asks for on a switched-off module
 * (docs/modules/decisions/0006-data-of-a-switched-off-module.md): the module's own data through its
 * `deleteData`, and the platform's rows of it, such as its notifications, in one transaction.
 * Modules never touch the platform's rows themselves. Once it commits, the module's `afterCommit`
 * runs, then the files go from disk.
 */
export class ModuleDataDeletion {
  readonly #dependencies: ModuleDataDeletionDependencies;

  constructor(dependencies: ModuleDataDeletionDependencies) {
    this.#dependencies = dependencies;
  }

  /** Throws for a module the registry doesn't know; a handler that throws rolls it all back. */
  async delete(moduleKey: string): Promise<void> {
    const { registry, database, familyId, files, notifications, madeThrough, logger } =
      this.#dependencies;
    const module = registry.get(moduleKey);
    if (module === undefined) throw new Error(`No module has the key ${moduleKey}`);
    const removed: DataRemoved = database.sqlite.transaction(() => {
      const dataRemoved = module.deleteData({ tx: database.db, familyId });
      notifications.deleteForModule(database.db, familyId, moduleKey);
      madeThrough.deleteForModule(database.db, familyId, moduleKey);
      files.recordDeletions(database.db, familyId, dataRemoved.filesToRemove);
      return dataRemoved;
    })();
    runModulesAfterCommit([removed], logger);
    await files.unlinkPending();
  }
}
