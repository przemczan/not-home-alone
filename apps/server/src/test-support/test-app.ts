import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import { pino } from "pino";
import { buildApp, type AppDependencies } from "../app.ts";
import { modules as instanceModules } from "../modules.ts";
import { createAccountsModule, type IssuedSetupLink } from "../modules/accounts/index.ts";
import { systemClock } from "../platform/clock.ts";
import { instanceOrigin, loadConfig, type Config } from "../platform/config.ts";
import { migrate } from "../platform/database/migrate.ts";
import { IN_MEMORY, openDatabase, type Database } from "../platform/database/open.ts";
import { DomainEventBus } from "../platform/events/domain-event-bus.ts";
import { ensureInstanceFamily } from "../platform/family.ts";
import { SessionEndedHook } from "../platform/http/caller.ts";
import type { ModuleDefinition, ModuleFactory } from "../platform/modules/index.ts";

export const migrationsFolder = fileURLToPath(new URL("../../drizzle/", import.meta.url));

export const silentLogger = pino({ level: "silent" });

/** The headers the web app sends with a data-changing request, from the default origin. */
export const apiHeaders = { origin: "http://localhost:8470", "x-nha-request": "1" } as const;

/** An in-memory database with every migration applied. */
export function migratedDatabase(): Database {
  const database = openDatabase(IN_MEMORY);
  migrate(database, { migrationsFolder, backupsFolder: "/nonexistent", logger: silentLogger });
  return database;
}

export interface TestApp {
  readonly app: FastifyInstance;
  readonly database: Database;
  /** The instance's family. */
  readonly familyId: string;
  /** Where members reach the instance, which set-up links point to. */
  readonly origin: string;
  /** The first admin's set-up link, as the `setup-link` server command issues it. */
  issueFirstAdminSetupLink(): IssuedSetupLink;
  close(): Promise<void>;
}

/** The app on a migrated in-memory database, for `inject()`. */
export async function buildTestApp(
  options: Pick<
    AppDependencies,
    "webRoot" | "extraRoutes" | "clock" | "passwordHasher" | "sessionEnded" | "liveUpdatesTiming"
  > & {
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
  } = {},
): Promise<TestApp> {
  const database = options.database ?? migratedDatabase();
  const config = options.config ?? loadConfig({});
  const familyId = ensureInstanceFamily(database.db);
  const app = await buildApp(config, {
    logger: silentLogger,
    db: database,
    familyId,
    events: options.events ?? new DomainEventBus(silentLogger),
    modules: (options.modules ?? instanceModules).map((module) =>
      typeof module === "function" ? module : () => module,
    ),
    ...(options.liveUpdatesTiming === undefined
      ? {}
      : { liveUpdatesTiming: options.liveUpdatesTiming }),
    ...(options.webRoot === undefined ? {} : { webRoot: options.webRoot }),
    ...(options.extraRoutes === undefined ? {} : { extraRoutes: options.extraRoutes }),
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    ...(options.passwordHasher === undefined ? {} : { passwordHasher: options.passwordHasher }),
    ...(options.sessionEnded === undefined ? {} : { sessionEnded: options.sessionEnded }),
  });
  return {
    app,
    database,
    familyId,
    origin: instanceOrigin(config),
    issueFirstAdminSetupLink() {
      // As the server command does: its own accounts module on the same database.
      return createAccountsModule({
        database,
        clock: options.clock ?? systemClock,
        origin: instanceOrigin(config),
        sessionEnded: new SessionEndedHook(),
        ...(options.passwordHasher === undefined ? {} : { passwordHasher: options.passwordHasher }),
      }).issueFirstAdminSetupLink.execute(familyId);
    },
    async close() {
      await app.close();
      if (options.database === undefined) database.sqlite.close();
    },
  };
}
