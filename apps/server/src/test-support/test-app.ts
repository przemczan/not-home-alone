import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import { pino } from "pino";
import { buildApp, type AppDependencies } from "../app.ts";
import { loadConfig, type Config } from "../platform/config.ts";
import { migrate } from "../platform/database/migrate.ts";
import { IN_MEMORY, openDatabase, type Database } from "../platform/database/open.ts";
import { DomainEventBus } from "../platform/events/domain-event-bus.ts";
import { ensureInstanceFamily } from "../platform/family.ts";

export const migrationsFolder = fileURLToPath(new URL("../../drizzle/", import.meta.url));

export const silentLogger = pino({ level: "silent" });

/** An in-memory database with every migration applied. */
export function migratedDatabase(): Database {
  const database = openDatabase(IN_MEMORY);
  migrate(database, { migrationsFolder, backupsFolder: "/nonexistent", logger: silentLogger });
  return database;
}

export interface TestApp {
  readonly app: FastifyInstance;
  readonly database: Database;
  close(): Promise<void>;
}

/** The app on a migrated in-memory database, for `inject()`. */
export async function buildTestApp(
  options: Pick<AppDependencies, "webRoot" | "extraRoutes"> & { readonly config?: Config } = {},
): Promise<TestApp> {
  const database = migratedDatabase();
  const config = options.config ?? loadConfig({});
  const app = await buildApp(config, {
    logger: silentLogger,
    db: database,
    familyId: ensureInstanceFamily(database.db),
    events: new DomainEventBus(silentLogger),
    ...(options.webRoot === undefined ? {} : { webRoot: options.webRoot }),
    ...(options.extraRoutes === undefined ? {} : { extraRoutes: options.extraRoutes }),
  });
  return {
    app,
    database,
    async close() {
      await app.close();
      database.sqlite.close();
    },
  };
}
