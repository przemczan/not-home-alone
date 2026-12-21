import { existsSync, readFileSync } from "node:fs";
import BetterSqlite3 from "better-sqlite3";
import { loadConfig } from "./platform/config.ts";
import {
  appliedMigrationTags,
  journalTags,
  migrationTags,
  unknownMigrationTags,
} from "./platform/database/migration-tags.ts";
import { dataPaths } from "./platform/paths.ts";
import { defaultMigrationsFolder } from "./main.ts";
import { CHECK_MIGRATIONS_USAGE } from "./server-command-line.ts";

/** The exit code when the database has a migration a journal lacks; 2 is wrong arguments. */
export const UNKNOWN_MIGRATIONS_EXIT = 3;

export type MigrationRefusalReason = "migrations-missing" | "rollback-unsafe";

export interface MigrationRefusal {
  readonly reason: MigrationRefusalReason;
  readonly tags: readonly string[];
}

/**
 * The refusals for the database file: `migrations-missing` when this release's journal lacks one
 * of its tags, and `rollback-unsafe` when the running release's journal, given as text, does. None
 * for a missing file or one without `schema_migrations`. Opens the file read-only, so it runs under
 * the running service and changes nothing.
 */
export function migrationRefusals(options: {
  readonly database: string;
  readonly migrationsFolder: string;
  readonly runningJournal?: string;
}): MigrationRefusal[] {
  if (!existsSync(options.database)) return [];
  const sqlite = new BetterSqlite3(options.database, { readonly: true, fileMustExist: true });
  let applied: string[];
  try {
    const table = sqlite
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
      .get();
    if (table === undefined) return [];
    applied = appliedMigrationTags(sqlite);
  } finally {
    sqlite.close();
  }
  const refusals: MigrationRefusal[] = [];
  const missing = unknownMigrationTags(applied, migrationTags(options.migrationsFolder));
  if (missing.length > 0) refusals.push({ reason: "migrations-missing", tags: missing });
  if (options.runningJournal !== undefined) {
    const unsafe = unknownMigrationTags(applied, journalTags(options.runningJournal));
    if (unsafe.length > 0) refusals.push({ reason: "rollback-unsafe", tags: unsafe });
  }
  return refusals;
}

export interface CheckMigrationsOptions {
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly printError: (text: string) => void;
  readonly migrationsFolder?: string;
}

/**
 * `check-migrations [--running-journal <path>]`, the shell update's check before it stops the
 * service (docs/installation/updates-and-backups.md): the new release runs it against the database
 * the running service uses, and against the running release's journal, read as data, as that
 * release may not have this command. Takes no lock, migrates nothing and writes nothing. Answers 0
 * when the database is known to both, 3 (`UNKNOWN_MIGRATIONS_EXIT`) with a line per reason on
 * stderr when it isn't, 2 for wrong arguments.
 */
export function runCheckMigrationsCommand(
  args: readonly string[],
  options: CheckMigrationsOptions,
): number {
  let runningJournalPath: string | undefined;
  if (args.length === 2 && args[0] === "--running-journal" && args[1] !== "") {
    runningJournalPath = args[1];
  } else if (args.length > 0) {
    options.printError(`Usage: ${CHECK_MIGRATIONS_USAGE}`);
    return 2;
  }
  const config = loadConfig(options.environment);
  const refusals = migrationRefusals({
    database: dataPaths(config.dataDir).database,
    migrationsFolder: options.migrationsFolder ?? defaultMigrationsFolder,
    ...(runningJournalPath === undefined
      ? {}
      : { runningJournal: readFileSync(runningJournalPath, "utf8") }),
  });
  for (const refusal of refusals) options.printError(refusalLine(refusal));
  return refusals.length === 0 ? 0 : UNKNOWN_MIGRATIONS_EXIT;
}

function refusalLine({ reason, tags }: MigrationRefusal): string {
  const list = tags.join(", ");
  const what =
    reason === "migrations-missing"
      ? `the new release doesn't know migration ${list} of the database, so it would run a renumbered migration again`
      : `the running release doesn't know migration ${list} of the database, so it couldn't restore its own backup on a rollback`;
  return `${reason}: ${what}. Nothing was changed and the service keeps running.`;
}
