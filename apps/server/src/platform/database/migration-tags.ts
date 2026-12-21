import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { Sqlite } from "./open.ts";

/**
 * Migrations are identified by their tag, and a shipped tag never changes: a database can be
 * opened, restored or updated by a release only when every tag it has applied is in that
 * release's journal. This module holds that rule once, for the restore check, the pre-update
 * guard and the shell update's check.
 */

const journalSchema = z.object({
  entries: z.array(z.object({ idx: z.number(), tag: z.string() })),
});

/** The tags of a drizzle-kit `_journal.json`, given its text, in the order they apply. */
export function journalTags(journalText: string): string[] {
  const journal = journalSchema.parse(JSON.parse(journalText));
  return journal.entries.toSorted((a, b) => a.idx - b.idx).map((entry) => entry.tag);
}

/** The release's migrations, in the order they apply. */
export function migrationTags(migrationsFolder: string): string[] {
  return journalTags(readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8"));
}

/** The migrations the database has recorded; it must have a `schema_migrations` table. */
export function appliedMigrationTags(sqlite: Sqlite): string[] {
  return sqlite
    .prepare<[], { tag: string }>("SELECT tag FROM schema_migrations")
    .all()
    .map((row) => row.tag);
}

/**
 * The database's applied tags that a release's journal lacks, in the database's order. Any such
 * tag means the release doesn't know that database: it would run a renumbered migration again,
 * or couldn't restore a backup of it.
 */
export function unknownMigrationTags(
  applied: readonly string[],
  known: readonly string[],
): string[] {
  const knownTags = new Set(known);
  return applied.filter((tag) => !knownTags.has(tag));
}
