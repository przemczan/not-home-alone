import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pino } from "pino";
import { BackupBusyError, RESTORED_SECRET_KEY } from "./platform/backups/index.ts";
import {
  hostRestore,
  nodeCommandRunner,
  nodeHealthFetch,
  nodeHostFs,
} from "./platform/backups/host-restore.ts";
import {
  RestoreInterruptedError,
  RestoreRefusedError,
  type RestoreResult,
} from "./platform/backups/restore.ts";
import { loadConfig, type Config } from "./platform/config.ts";
import { DataInUseError, takeInstanceLock } from "./platform/instance-lock.ts";
import { configuredDataPaths, dataPaths } from "./platform/paths.ts";
import { secretKeySource } from "./platform/secret-key.ts";
import { holdsFilesFolderMarker, nodeFilesFolderFs } from "./platform/storage/files-folder.ts";
import { FilesFolderNotMountedError } from "./platform/storage/files-folder-move.ts";
import { readFilesFolderState } from "./platform/storage/files-folder-state.ts";
import { defaultMigrationsFolder } from "./main.ts";
import { openServerCommands } from "./open-server-commands.ts";
import { RESTORE_USAGE } from "./server-command-line.ts";

/** Settings › Integrations in the web app. */
const INTEGRATIONS_PATH = "/settings/integrations";

/** `/run/systemd/system` exists while systemd is the init system (sd_booted(3)). */
const SYSTEMD_RUNTIME_FOLDER = "/run/systemd/system";

/** The server's folder, holding `dist/cli.js`: one level up from both `src/` and `dist/`. */
const defaultServerFolder = fileURLToPath(new URL("..", import.meta.url));

export interface RestoreCommandOptions {
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly workingFolder: string;
  readonly isRoot: boolean;
  readonly hasSystemd: boolean;
  readonly print: (text: string) => void;
  readonly printError: (text: string) => void;
  readonly migrationsFolder?: string;
  /** The root step on a systemd host; `hostRestore` with the real system by default. */
  readonly restoreOnHost?: (source: string) => Promise<number>;
}

/**
 * `restore <source>` (docs/installation/updates-and-backups.md#restore): as root on a systemd host,
 * the root step, which stops the service, runs this command again as the service user and starts
 * the service; as any other user, the data step, under the data volume's lock. Root without
 * systemd is a container run as root, where the data would end up root's: refused. Answers the exit
 * code: 2 for wrong arguments, 1 when the restore failed or was refused.
 */
export async function runRestoreCommand(
  args: readonly string[],
  options: RestoreCommandOptions,
): Promise<number> {
  const [source, ...rest] = args;
  if (source === undefined || source === "" || rest.length > 0) {
    options.printError(`Usage: ${RESTORE_USAGE}`);
    return 2;
  }
  if (options.isRoot) {
    if (!options.hasSystemd) {
      options.printError(
        "Without systemd, run restore as the service user, so the restored data stays its own",
      );
      return 1;
    }
    return (options.restoreOnHost ?? restoreOnSystemdHost(options))(source);
  }
  return restoreAsServiceUser(source, options);
}

/** The options for the process: the real environment, user and system. */
export function processRestoreOptions(): RestoreCommandOptions {
  return {
    environment: process.env,
    workingFolder: process.cwd(),
    isRoot: process.getuid?.() === 0,
    hasSystemd: existsSync(SYSTEMD_RUNTIME_FOLDER),
    print: (text) => process.stdout.write(`${text}\n`),
    printError: (text) => process.stderr.write(`${text}\n`),
  };
}

function restoreOnSystemdHost(options: RestoreCommandOptions): (source: string) => Promise<number> {
  return (source) =>
    hostRestore({
      source,
      workingDirectory: options.workingFolder,
      node: process.execPath,
      serverFolder: defaultServerFolder,
      runner: nodeCommandRunner,
      fs: nodeHostFs,
      fetch: nodeHealthFetch,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: () => Date.now(),
      print: options.print,
      printError: options.printError,
    });
}

/**
 * The data step: takes the data volume's lock, so it refuses under a running server, then opens
 * the data as the commands do and restores into the files folder in use. It runs on an
 * interrupted restore's data, which only it may: running it again is the way out.
 */
async function restoreAsServiceUser(
  source: string,
  options: RestoreCommandOptions,
): Promise<number> {
  const config = loadConfig(options.environment);
  const notMounted = await filesFolderNotMounted(config.dataDir);
  if (notMounted !== undefined) {
    options.printError(notMounted.message);
    return 1;
  }
  const paths = configuredDataPaths(config.dataDir);
  mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
  let lock;
  try {
    lock = takeInstanceLock(paths);
  } catch (error) {
    if (!(error instanceof DataInUseError)) throw error;
    options.printError(`${error.message}; stop it before restoring`);
    return 1;
  }
  try {
    const migrationsFolder = options.migrationsFolder ?? defaultMigrationsFolder;
    // Log lines go to stderr, so stdout holds the command's answer alone.
    const logger = pino(
      { level: config.logLevel === "info" ? "warn" : config.logLevel },
      process.stderr,
    );
    let opened;
    try {
      opened = openServerCommands({
        config,
        paths,
        environment: options.environment,
        migrationsFolder,
        logger,
      });
    } catch (error) {
      if (!isDamagedDatabase(error)) throw error;
      options.printError(
        `The current database ${paths.database} is damaged (${error.message}), so it can't be kept before the restore. Move ${config.dataDir} aside by hand, keeping it, then run restore again`,
      );
      return 1;
    }
    try {
      const result = await opened.commands.restore({
        source,
        workingFolder: options.workingFolder,
        paths,
        migrationsFolder,
        keySource: secretKeySource({ environment: options.environment, dataDir: config.dataDir }),
        releaseData: opened.close,
      });
      options.print(restoredMessage(result, config));
      return 0;
    } catch (error) {
      if (!isRestoreRefusal(error)) throw error;
      options.printError(error.message);
      return 1;
    } finally {
      await opened.close();
    }
  } finally {
    lock.release();
  }
}

/**
 * The files folder in use isn't on its disk: the disk isn't mounted, and restoring into its empty
 * mount point would put the files on the server's own disk, where the server refuses to start on
 * them.
 */
async function filesFolderNotMounted(
  dataDir: string,
): Promise<FilesFolderNotMountedError | undefined> {
  const { inUse } = readFilesFolderState(dataPaths(dataDir).filesFolderState);
  if (inUse === null || (await holdsFilesFolderMarker(nodeFilesFolderFs, inUse))) return undefined;
  return new FilesFolderNotMountedError(inUse);
}

function isRestoreRefusal(error: unknown): error is Error {
  return (
    error instanceof RestoreRefusedError ||
    error instanceof RestoreInterruptedError ||
    error instanceof BackupBusyError
  );
}

function isDamagedDatabase(error: unknown): error is Error {
  return (
    error instanceof Error &&
    "code" in error &&
    (error.code === "SQLITE_CORRUPT" || error.code === "SQLITE_NOTADB")
  );
}

export function restoredMessage(
  result: RestoreResult,
  config: Pick<Config, "dataDir" | "publicOrigin">,
): string {
  const lines = [
    `Restored from ${result.restoredFrom}. The data before the restore is kept as ${result.keptAs}.`,
  ];
  if (result.keyReplaced) {
    lines.push(`The backup's secret.key replaced the server's; the old one is kept there too.`);
  }
  if (result.keyPending) {
    lines.push(
      `The backup's secret key differs from the one given as a secret: replace that secret with ${join(config.dataDir, RESTORED_SECRET_KEY)} before starting the server.`,
    );
  }
  if (result.connections > 0) {
    const integrations = `${config.publicOrigin ?? ""}${INTEGRATIONS_PATH}`;
    lines.push(
      `The backup's connections (${String(result.connections)}) are back and can sign in again, even any ended since. Check them in Settings › Integrations: ${integrations}`,
    );
  }
  return lines.join("\n");
}
