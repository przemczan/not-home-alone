import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { GIB } from "@nothomealone/contracts";
import type { FastifyInstance } from "fastify";
import { pino } from "pino";
import { buildApp, type AppDependencies } from "../app.ts";
import { modules as instanceModules } from "../modules.ts";
import type {
  GoogleIdTokenVerifier,
  IssuedSetupLink,
  PasskeyVerifier,
  SsoProtocol,
} from "../modules/accounts/index.ts";
import { systemClock } from "../platform/clock.ts";
import { instanceOrigin, loadConfig, type Config } from "../platform/config.ts";
import { migrate } from "../platform/database/migrate.ts";
import { IN_MEMORY, openDatabase, type Database } from "../platform/database/open.ts";
import { DomainEventBus } from "../platform/events/domain-event-bus.ts";
import { ensureInstanceFamily } from "../platform/family.ts";
import type { Logger } from "../platform/logger.ts";
import type { ModuleDefinition, ModuleFactory } from "../platform/modules/index.ts";
import type { OutgoingFetch } from "../platform/outgoing-requests/outgoing-fetch.ts";
import type { OutgoingRequests } from "../platform/outgoing-requests/outgoing-request.ts";
import { dataPaths, ensureDataFolders } from "../platform/paths.ts";
import { SECRET_KEY_BYTES } from "../platform/secret-key.ts";
import type { FileStorage } from "../platform/storage/file-storage.ts";
import type { FreeSpace } from "../platform/storage/free-space.ts";
import { LocalDiskFileStorage } from "../platform/storage/local-disk-file-storage.ts";
import type { Fetch } from "../platform/updates/index.ts";
import { createServerCommands } from "../server-commands.ts";
import { FakeGoogleIdTokenVerifier } from "./fake-google-id-token-verifier.ts";
import { FakePasskeyVerifier } from "./fake-passkey-verifier.ts";
import { FakeHostResolver } from "./fake-host-resolver.ts";
import { FakePushSender } from "./fake-push-sender.ts";
import { FakeSsoProtocol } from "./fake-sso-protocol.ts";
import { unreachableOutgoingFetch, unreachableOutgoingRequests } from "./unused-outgoing.ts";

export const migrationsFolder = fileURLToPath(new URL("../../drizzle/", import.meta.url));

export const silentLogger = pino({ level: "silent" });

/** The headers the web app sends with a data-changing request, from the default origin. */
export const apiHeaders = { origin: "http://localhost:8470", "x-nha-request": "1" } as const;

/** An in-memory database with every migration applied. */
export function migratedDatabase(): Database {
  const database = openDatabase(IN_MEMORY);
  migrate(database, {
    migrationsFolder,
    backupsFolder: "/nonexistent",
    snapshotWorkFolder: "/nonexistent",
    logger: silentLogger,
  });
  return database;
}

export interface TestFileStorage {
  readonly files: LocalDiskFileStorage;
  /** The data folder the storage's `files/` and `files-incoming/` are in. */
  readonly dataDir: string;
  /** Closes the storage and removes its data folder. */
  close(): Promise<void>;
}

/** The storage port on a data folder of its own in the system's temporary folder. */
export async function temporaryFileStorage(
  database: Database,
  options: { readonly afterRename?: (fileId: string) => Promise<void> } = {},
): Promise<TestFileStorage> {
  const dataDir = await mkdtemp(join(tmpdir(), "nothomealone-files-"));
  const paths = dataPaths(dataDir);
  ensureDataFolders(paths);
  const files = new LocalDiskFileStorage({ database, paths, logger: silentLogger, ...options });
  return {
    files,
    dataDir,
    async close() {
      await files.close();
      await rm(dataDir, { recursive: true, force: true });
    },
  };
}

export interface TestApp {
  readonly app: FastifyInstance;
  readonly database: Database;
  readonly files: FileStorage;
  /** The data folder the server keeps its backups in. */
  readonly dataDir: string;
  /** The instance's family. */
  readonly familyId: string;
  /** Where members reach the instance, which set-up links point to. */
  readonly origin: string;
  /** The first admin's set-up link, as the `setup-link` server command issues it. */
  issueFirstAdminSetupLink(): IssuedSetupLink;
  /** A locked-out admin's link, as the `reset-admin` server command issues it. */
  resetAdmin(username: string): Promise<IssuedSetupLink>;
  /** Every push the server and its commands sent; no push service is reached. */
  readonly pushSender: FakePushSender;
  /** Resolves the mobile app's push endpoints; no DNS server is reached. */
  readonly pushResolver: FakeHostResolver;
  close(): Promise<void>;
}

/** Far above any reserve: the free space a test sees unless it passes its own. */
const ampleFreeSpace: FreeSpace = { availableBytes: () => Promise.resolve(1024 * GIB) };

/** Refuses every request, as tests reach no network. */
/** The app link tests' app sign-ins send codes to; the server's own list is empty for now. */
export const TEST_APP_REDIRECT_URI = "https://app.example.test/sign-in";

const noNetwork: Fetch = () => Promise.reject(new TypeError("Tests reach no network"));

/** The app on a migrated in-memory database, for `inject()`. */
export async function buildTestApp(
  options: Pick<
    AppDependencies,
    | "webRoot"
    | "extraRoutes"
    | "clock"
    | "passwordHasher"
    | "avatarProcessor"
    | "sessionEnded"
    | "liveUpdatesTiming"
    | "freeSpace"
    | "apiVersions"
    | "apiRateLimit"
    | "updates"
    | "gitCheckTiming"
    | "random"
    | "allowedAppRedirectUris"
    | "googleServerClientId"
    | "mailSender"
  > & {
    /** One that refuses every request when left out: no test reaches GitHub. */
    readonly fetch?: Fetch;
    /** A {@link FakeSsoProtocol} of its own when left out. */
    readonly ssoProtocol?: SsoProtocol;
    /** A {@link FakeGoogleIdTokenVerifier} of its own when left out: no test reaches Google. */
    readonly googleIdTokenVerifier?: GoogleIdTokenVerifier;
    /** A {@link FakePasskeyVerifier} of its own when left out: no test has an authenticator. */
    readonly passkeyVerifier?: PasskeyVerifier;
    /** A {@link FakePushSender} of its own when left out: no test reaches a push service. */
    readonly pushSender?: FakePushSender;
    /** A {@link FakeHostResolver} of its own when left out: no test reaches a DNS server. */
    readonly pushResolver?: FakeHostResolver;
    /** One that fails every fetch when left out: no test reaches a network. */
    readonly outgoingFetch?: OutgoingFetch;
    /** One that reaches nothing when left out: no test reaches a network. */
    readonly outgoingRequests?: OutgoingRequests;
    /** `0.0.0-test` when left out. */
    readonly release?: string;
    readonly config?: Config;
    /**
     * The instance's modules when left out. A definition stands for a module that uses no port of
     * the platform, as most tests' modules don't.
     */
    readonly modules?: readonly (ModuleDefinition | ModuleFactory)[];
    /** A bus of its own when left out. */
    readonly events?: DomainEventBus;
    /** A database of its own, migrated, when left out; it stays open after `close()`. */
    readonly database?: Database;
    /** One of its own when left out; a restarted server opens what was sealed with the first's. */
    readonly secretKey?: Buffer;
    /** A storage of its own on a temporary data folder when left out; it stays open after `close()`. */
    readonly files?: FileStorage;
    /** A silent one when left out; a test reading the server's log lines passes its own. */
    readonly logger?: Logger;
    /**
     * The folder ffmpeg and ffprobe are run from, such as an empty one for a server without them;
     * the run environment's `FFMPEG_DIR` when left out.
     */
    readonly ffmpegDir?: string;
  } = {},
): Promise<TestApp> {
  const database = options.database ?? migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const storage =
    options.files === undefined
      ? await temporaryFileStorage(database)
      : { files: options.files, close: async () => undefined };
  const { files } = storage;
  // As in the server, its storage, its backups and its commands share one data folder: the
  // storage's own, so a backup never reaches the default data folder of the machine running tests.
  const givenConfig = options.config ?? loadConfig({});
  const ffmpegDir = options.ffmpegDir ?? process.env["FFMPEG_DIR"] ?? givenConfig.ffmpegDir;
  const config = {
    ...givenConfig,
    ...("dataDir" in storage ? { dataDir: storage.dataDir } : {}),
    ffmpegDir,
  };
  // The server and its commands share the instance's secret key, as they do from its file.
  const secretKey = options.secretKey ?? randomBytes(SECRET_KEY_BYTES);
  const pushSender = options.pushSender ?? new FakePushSender();
  const pushResolver = options.pushResolver ?? new FakeHostResolver();
  const app = await buildApp(config, {
    logger: options.logger ?? silentLogger,
    db: database,
    familyId,
    release: options.release ?? "0.0.0-test",
    migrationsFolder,
    ...(options.apiVersions === undefined ? {} : { apiVersions: options.apiVersions }),
    events: options.events ?? new DomainEventBus(silentLogger),
    files,
    secretKey,
    ssoProtocol: options.ssoProtocol ?? new FakeSsoProtocol(),
    googleIdTokenVerifier: options.googleIdTokenVerifier ?? new FakeGoogleIdTokenVerifier(),
    ...(options.googleServerClientId === undefined
      ? {}
      : { googleServerClientId: options.googleServerClientId }),
    passkeyVerifier: options.passkeyVerifier ?? new FakePasskeyVerifier(),
    allowedAppRedirectUris: options.allowedAppRedirectUris ?? [TEST_APP_REDIRECT_URI],
    pushSender,
    pushResolver,
    ...(options.mailSender === undefined ? {} : { mailSender: options.mailSender }),
    modules: (options.modules ?? instanceModules).map((module) =>
      typeof module === "function" ? module : () => module,
    ),
    ...(options.liveUpdatesTiming === undefined
      ? {}
      : { liveUpdatesTiming: options.liveUpdatesTiming }),
    ...(options.webRoot === undefined ? {} : { webRoot: options.webRoot }),
    ...(options.extraRoutes === undefined ? {} : { extraRoutes: options.extraRoutes }),
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    ...(options.apiRateLimit === undefined ? {} : { apiRateLimit: options.apiRateLimit }),
    ...(options.updates === undefined ? {} : { updates: options.updates }),
    ...(options.gitCheckTiming === undefined ? {} : { gitCheckTiming: options.gitCheckTiming }),
    fetch: options.fetch ?? noNetwork,
    outgoingFetch: options.outgoingFetch ?? unreachableOutgoingFetch,
    outgoingRequests: options.outgoingRequests ?? unreachableOutgoingRequests,
    ...(options.random === undefined ? {} : { random: options.random }),
    // Ample by default, so the free space check at start never alerts whatever the machine's disk.
    freeSpace: options.freeSpace ?? ampleFreeSpace,
    ...(options.passwordHasher === undefined ? {} : { passwordHasher: options.passwordHasher }),
    ...(options.avatarProcessor === undefined ? {} : { avatarProcessor: options.avatarProcessor }),
    ...(options.sessionEnded === undefined ? {} : { sessionEnded: options.sessionEnded }),
  });
  // As the server commands run: their own accounts module on the same database and data folder.
  const serverCommands = createServerCommands({
    database,
    familyId,
    clock: options.clock ?? systemClock,
    origin: instanceOrigin(config),
    files,
    dataFolder: config.dataDir,
    paths: dataPaths(config.dataDir),
    release: options.release ?? "0.0.0-test",
    secretKey,
    defaultLanguage: config.defaultLanguage,
    pushSender,
    ...(options.mailSender === undefined ? {} : { mailSender: options.mailSender }),
    logger: silentLogger,
    ...(options.passwordHasher === undefined ? {} : { passwordHasher: options.passwordHasher }),
  });
  return {
    app,
    database,
    files,
    dataDir: config.dataDir,
    familyId,
    origin: instanceOrigin(config),
    issueFirstAdminSetupLink: () => serverCommands.setupLink(),
    resetAdmin: (username) => serverCommands.resetAdmin(username),
    pushSender,
    pushResolver,
    async close() {
      await app.close();
      await storage.close();
      if (options.database === undefined) database.sqlite.close();
    },
  };
}
