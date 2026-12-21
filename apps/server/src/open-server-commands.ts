import { systemClock } from "./platform/clock.ts";
import { instanceOrigin, type Config } from "./platform/config.ts";
import { prepareDatabase } from "./platform/database/migrate.ts";
import { ensureInstanceFamily } from "./platform/family.ts";
import type { Logger } from "./platform/logger.ts";
import { ensureDataFolders, type DataPaths } from "./platform/paths.ts";
import { readRelease } from "./platform/release.ts";
import { loadSecretKey } from "./platform/secret-key.ts";
import { LocalDiskFileStorage } from "./platform/storage/local-disk-file-storage.ts";
import { defaultReleaseFiles } from "./main.ts";
import { createServerCommands, type ServerCommands } from "./server-commands.ts";

export interface OpenedServerCommands {
  readonly commands: ServerCommands;
  /** Closes the file storage, then the database; a second call does nothing. */
  readonly close: () => Promise<void>;
}

export interface OpenServerCommandsOptions {
  readonly config: Config;
  readonly paths: DataPaths;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly migrationsFolder: string;
  readonly logger: Logger;
}

/**
 * Opens the data as the running server does (folders, the secret key, the migrated database, the
 * file storage) and builds the server commands on it.
 */
export function openServerCommands(options: OpenServerCommandsOptions): OpenedServerCommands {
  const { config, paths, logger } = options;
  ensureDataFolders(paths);
  const secretKey = loadSecretKey({ environment: options.environment, dataDir: config.dataDir });
  const database = prepareDatabase(paths, { migrationsFolder: options.migrationsFolder, logger });
  const files = new LocalDiskFileStorage({ database, paths, logger });
  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    // Waits for the unlinks a backup let go of, before the database closes.
    await files.close();
    database.sqlite.close();
  };
  try {
    const commands = createServerCommands({
      database,
      familyId: ensureInstanceFamily(database.db),
      clock: systemClock,
      origin: instanceOrigin(config),
      files,
      dataFolder: config.dataDir,
      paths,
      installMethod: config.installMethod,
      release: readRelease(defaultReleaseFiles),
      mapBuildSource: config.locationMapSource,
      secretKey,
      defaultLanguage: config.defaultLanguage,
      logger,
    });
    return { commands, close };
  } catch (error) {
    database.sqlite.close();
    throw error;
  }
}
