import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import type { DestinationStream } from "pino";
import { buildApp } from "./app.ts";
import { modules } from "./modules.ts";
import { JoseGoogleIdTokenVerifier, SsoProtocolByKind } from "./modules/accounts/index.ts";
import { systemClock } from "./platform/clock.ts";
import { ConfigError, loadConfig } from "./platform/config.ts";
import { prepareDatabase } from "./platform/database/migrate.ts";
import type { Database } from "./platform/database/open.ts";
import { DomainEventBus } from "./platform/events/domain-event-bus.ts";
import { ensureInstanceFamily } from "./platform/family.ts";
import { createLogger, type Logger } from "./platform/logger.ts";
import { emptyMediaWork } from "./platform/media/index.ts";
import { takeInstanceLock, type InstanceLock } from "./platform/instance-lock.ts";
import { dataPaths, ensureDataFolders, type DataPaths } from "./platform/paths.ts";
import { settleFilesFolder } from "./platform/storage/files-folder-move.ts";
import { readRelease, type ReleaseFiles } from "./platform/release.ts";
import { assertNoInterruptedRestore } from "./platform/restore-marker.ts";
import { assertNoPendingRestoredKey, loadSecretKey } from "./platform/secret-key.ts";
import { LocalDiskFileStorage } from "./platform/storage/local-disk-file-storage.ts";
import { extendingStartTimeout, notifyReady } from "./platform/systemd-notify.ts";

/** `apps/server/drizzle/`, one level up from both `src/main.ts` and `dist/main.js`. */
export const defaultMigrationsFolder = fileURLToPath(new URL("../drizzle/", import.meta.url));

/**
 * Where the release is read from: `VERSION` at the release's top folder, two levels up from
 * `dist/main.js`; run from the repository, where there is none, the root `package.json`.
 */
export const defaultReleaseFiles: ReleaseFiles = {
  versionFile: fileURLToPath(new URL("../../VERSION", import.meta.url)),
  packageFile: fileURLToPath(new URL("../../../package.json", import.meta.url)),
};

/** The release's top folder, two levels up from `dist/main.js`, as {@link defaultReleaseFiles}. */
export const defaultReleaseRoot = fileURLToPath(new URL("../../", import.meta.url));

/** `dist/web/`, next to `dist/main.js`, where the build copies the web app. */
export const defaultWebRoot = fileURLToPath(new URL("./web/", import.meta.url));

export interface StartOptions {
  /** Where log lines go; stdout by default. */
  readonly logDestination?: DestinationStream;
  readonly migrationsFolder?: string;
  /** The built web app; `null` serves none. */
  readonly webRoot?: string | null;
  /** Called once the server is ready; tells systemd by default. */
  readonly notifyReady?: (logger: Logger) => Promise<void>;
}

export interface ServerHandle {
  readonly app: FastifyInstance;
  /** Stops taking requests, lets running ones finish, then closes the file storage and the database. */
  close(): Promise<void>;
}

/**
 * Starts the server: config, logger, the data volume's lock, the files folder (moving the files to
 * the one the admin chose), data folders, the secret key, database (snapshot and migrations, before
 * listening), the instance's family, the file storage's start sweep, the media work folder's, the
 * app, then listens and reports ready. Throws, after logging why, when any step fails; a {@link ConfigError} is thrown
 * before there is a logger.
 */
export async function startServer(
  environment: Readonly<Record<string, string | undefined>>,
  options: StartOptions = {},
): Promise<ServerHandle> {
  const config = loadConfig(environment);
  const logger = createLogger(config.logLevel, options.logDestination);
  if (config.demoMode) {
    logger.warn("Demo mode is on: admins need no second factor. Keep no real family data here");
  }
  let lock: InstanceLock | undefined;
  let database: Database | undefined;
  let files: LocalDiskFileStorage | undefined;
  let app: FastifyInstance | undefined;
  try {
    lock = holdDataFolder(dataPaths(config.dataDir), config.dataDir);
    const filesFolder = await extendingStartTimeout({ environment, logger }, () =>
      settleFilesFolder({
        dataFolder: config.dataDir,
        stateFile: dataPaths(config.dataDir).filesFolderState,
        logger,
      }),
    );
    const paths = dataPaths(config.dataDir, filesFolder.filesRoot);
    ensureDataFolders(paths);
    const secretKey = loadSecretKey({ environment, dataDir: config.dataDir });
    assertNoPendingRestoredKey(config.dataDir, secretKey);
    const migrationsFolder = options.migrationsFolder ?? defaultMigrationsFolder;
    database = prepareDatabase(paths, { migrationsFolder, logger });
    const familyId = ensureInstanceFamily(database.db);
    files = new LocalDiskFileStorage({ database, paths, logger });
    await files.startSweep();
    await emptyMediaWork(paths.mediaWork);
    const webRoot = servedWebRoot(options.webRoot, logger);
    app = await buildApp(config, {
      logger,
      db: database,
      familyId,
      release: readRelease(defaultReleaseFiles),
      releaseRoot: defaultReleaseRoot,
      migrationsFolder,
      events: new DomainEventBus(logger),
      files,
      filesFolder,
      modules,
      secretKey,
      ssoProtocol: new SsoProtocolByKind({
        clock: systemClock,
        allowLoopbackHttp: !config.production,
        ...(config.appleSignInOrigin === undefined
          ? {}
          : { appleOrigin: config.appleSignInOrigin }),
      }),
      googleIdTokenVerifier: new JoseGoogleIdTokenVerifier({ clock: systemClock }),
      ...(webRoot === undefined ? {} : { webRoot }),
    });
    await app.listen({ host: config.listenHost, port: config.listenPort });
    if (options.notifyReady === undefined) await notifyReady({ environment, logger });
    else await options.notifyReady(logger);
  } catch (error) {
    logger.fatal({ err: error }, "The server could not start");
    await app?.close();
    await files?.close();
    database?.sqlite.close();
    lock?.release();
    throw error;
  }

  const started = { app, database, files, lock };
  return {
    app,
    async close() {
      try {
        await started.app.close();
        await started.files.close();
        started.database.sqlite.close();
      } finally {
        started.lock.release();
      }
    },
  };
}

/**
 * Takes the data volume's lock before anything in it is touched, then refuses a data folder a
 * restore stopped midway in (docs/installation/updates-and-backups.md#restore).
 */
function holdDataFolder(paths: DataPaths, dataDir: string): InstanceLock {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const lock = takeInstanceLock(paths);
  try {
    assertNoInterruptedRestore(paths);
  } catch (error) {
    lock.release();
    throw error;
  }
  return lock;
}

function servedWebRoot(webRoot: string | null | undefined, logger: Logger): string | undefined {
  if (webRoot === null) return undefined;
  const root = webRoot ?? defaultWebRoot;
  if (existsSync(join(root, "index.html"))) return root;
  logger.warn({ webRoot: root }, "The web app is not built; serving the API only");
  return undefined;
}

/** The process's entry: starts the server and stops it on SIGTERM or SIGINT. */
async function main(): Promise<void> {
  let server: ServerHandle;
  try {
    server = await startServer(process.env);
  } catch (error) {
    // Every other failure was logged by startServer.
    if (error instanceof ConfigError) process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
  const stop = (): void => {
    server.close().then(
      () => process.exit(0),
      (error: unknown) => {
        server.app.log.error({ err: error }, "The server did not stop cleanly");
        process.exit(1);
      },
    );
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

if (import.meta.main) await main();
