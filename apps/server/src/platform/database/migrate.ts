import { closeSync, openSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { fileTimestamp } from "../backups/layout.ts";
import type { Logger } from "../logger.ts";
import type { DataPaths } from "../paths.ts";
import { openDatabase, type Database, type Sqlite } from "./open.ts";

/** Thrown when a migration fails; the database is left as it was before that migration. */
export class MigrationError extends Error {
  override readonly name = "MigrationError";
  readonly tag: string;

  constructor(tag: string, options: ErrorOptions) {
    const reason = options.cause instanceof Error ? `: ${options.cause.message}` : "";
    super(`Migration ${tag} failed and was rolled back${reason}`, options);
    this.tag = tag;
  }
}

export interface MigrateOptions {
  /** drizzle-kit's output folder, holding `meta/_journal.json` and one `<tag>.sql` per entry. */
  readonly migrationsFolder: string;
  /** Where the pre-migration snapshot of a file database goes. */
  readonly backupsFolder: string;
  readonly logger: Logger;
  readonly now?: () => Date;
}

export interface MigrationResult {
  readonly applied: readonly string[];
  /** The pre-migration snapshot, taken only when a file database had migrations to apply. */
  readonly snapshot: string | undefined;
}

const journalSchema = z.object({
  entries: z.array(z.object({ idx: z.number(), tag: z.string() })),
});

const STATEMENT_BREAKPOINT = "--> statement-breakpoint";
const SNAPSHOT_PATTERN = /^pre-migration-\d{8}T\d{9}Z\.sqlite$/;

/**
 * Applies the migrations the database hasn't recorded in `schema_migrations`, each in its own
 * transaction (docs/architecture/decisions/0002-sqlite-database.md). A file database is first
 * copied to `pre-migration-<UTC timestamp>.sqlite`; once every migration succeeded, older such
 * snapshots are deleted.
 */
export function migrate(database: Database, options: MigrateOptions): MigrationResult {
  const { sqlite } = database;
  const now = options.now ?? (() => new Date());
  sqlite.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (tag TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)",
  );
  const pending = pendingMigrations(sqlite, options.migrationsFolder);
  if (pending.length === 0) {
    options.logger.info("The database schema is up to date");
    return { applied: [], snapshot: undefined };
  }

  const snapshot = sqlite.memory ? undefined : takeSnapshot(sqlite, options.backupsFolder, now());
  if (snapshot !== undefined) options.logger.info({ snapshot }, "Took a pre-migration snapshot");

  for (const tag of pending) {
    try {
      applyMigration(sqlite, tag, readStatements(options.migrationsFolder, tag), now());
    } catch (error) {
      const failure = new MigrationError(tag, { cause: error });
      options.logger.error({ err: error, tag, snapshot }, failure.message);
      throw failure;
    }
    options.logger.info({ tag }, "Applied a migration");
  }

  if (snapshot !== undefined) deleteOlderSnapshots(options.backupsFolder, snapshot);
  return { applied: pending, snapshot };
}

function pendingMigrations(sqlite: Sqlite, migrationsFolder: string): string[] {
  const applied = new Set(appliedMigrationTags(sqlite));
  return migrationTags(migrationsFolder).filter((tag) => !applied.has(tag));
}

/** The release's migrations, in the order they apply. */
export function migrationTags(migrationsFolder: string): string[] {
  const journal = journalSchema.parse(
    JSON.parse(readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8")),
  );
  return journal.entries.toSorted((a, b) => a.idx - b.idx).map((entry) => entry.tag);
}

/** The migrations the database has recorded; it must have a `schema_migrations` table. */
export function appliedMigrationTags(sqlite: Sqlite): string[] {
  return sqlite
    .prepare<[], { tag: string }>("SELECT tag FROM schema_migrations")
    .all()
    .map((row) => row.tag);
}

function readStatements(migrationsFolder: string, tag: string): string[] {
  return readFileSync(join(migrationsFolder, `${tag}.sql`), "utf8")
    .split(STATEMENT_BREAKPOINT)
    .map((statement) => statement.trim())
    .filter((statement) => statement !== "");
}

/**
 * Foreign keys are off while a migration runs, as SQLite's table rebuild needs
 * (https://sqlite.org/lang_altertable.html#otheralter): with them on, a rebuild's `DROP TABLE`
 * would cascade into the tables pointing at it. The PRAGMA does nothing inside a transaction, so
 * it is switched outside, and `foreign_key_check` stands in for the checks it turned off.
 */
function applyMigration(
  sqlite: Sqlite,
  tag: string,
  statements: readonly string[],
  at: Date,
): void {
  sqlite.pragma("foreign_keys = OFF");
  try {
    sqlite.exec("BEGIN IMMEDIATE");
    try {
      for (const statement of statements) sqlite.exec(statement);
      const violations: unknown = sqlite.pragma("foreign_key_check");
      if (Array.isArray(violations) && violations.length > 0) {
        throw new Error(`it leaves ${violations.length} foreign key violation(s)`);
      }
      sqlite
        .prepare("INSERT INTO schema_migrations (tag, applied_at) VALUES (?, ?)")
        .run(tag, at.getTime());
      sqlite.exec("COMMIT");
    } catch (error) {
      // SQLite may have rolled back already, on some errors.
      if (sqlite.inTransaction) sqlite.exec("ROLLBACK");
      throw error;
    }
  } finally {
    sqlite.pragma("foreign_keys = ON");
  }
}

function takeSnapshot(sqlite: Sqlite, backupsFolder: string, at: Date): string {
  const file = join(backupsFolder, `pre-migration-${fileTimestamp(at)}.sqlite`);
  // Created empty and private first (failing if it exists), so the copy is never readable by others.
  closeSync(openSync(file, "wx", 0o600));
  try {
    sqlite.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
  } catch (error) {
    rmSync(file, { force: true });
    throw error;
  }
  return file;
}

function deleteOlderSnapshots(backupsFolder: string, keep: string): void {
  for (const name of readdirSync(backupsFolder)) {
    const file = join(backupsFolder, name);
    if (SNAPSHOT_PATTERN.test(name) && file !== keep) rmSync(file, { force: true });
  }
}

export interface PrepareDatabaseOptions {
  readonly migrationsFolder: string;
  readonly logger: Logger;
}

/** Opens the database file and migrates it; the server listens only after this succeeded. */
export function prepareDatabase(paths: DataPaths, options: PrepareDatabaseOptions): Database {
  const database = openDatabase(paths.database);
  try {
    migrate(database, { ...options, backupsFolder: paths.backups });
  } catch (error) {
    database.sqlite.close();
    throw error;
  }
  return database;
}
