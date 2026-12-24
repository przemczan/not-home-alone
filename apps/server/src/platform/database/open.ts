import { chmodSync, closeSync, openSync } from "node:fs";
import BetterSqlite3 from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { textMatches, wordsOf } from "../search/word-match.ts";
import * as schema from "./schema.ts";

export const IN_MEMORY = ":memory:";

export type Sqlite = BetterSqlite3.Database;
export type Db = BetterSQLite3Database<typeof schema>;

/** The open database: the raw better-sqlite3 handle and its Drizzle wrapper. */
export interface Database {
  readonly sqlite: Sqlite;
  readonly db: Db;
}

/**
 * Opens the database file, creating it readable by the service's user alone, or an in-memory
 * database for `:memory:`, with the PRAGMAs of docs/architecture/decisions/0002-sqlite-database.md.
 */
export function openDatabase(file: string): Database {
  if (file !== IN_MEMORY) {
    closeSync(openSync(file, "a", 0o600));
    chmodSync(file, 0o600);
  }
  const sqlite = new BetterSqlite3(file);
  try {
    // An in-memory database has no WAL; it would stay in "memory" journal mode anyway.
    if (file !== IN_MEMORY) sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("synchronous = NORMAL");
    sqlite.pragma("foreign_keys = ON");
    sqlite.pragma("busy_timeout = 5000");
    addTextMatches(sqlite);
  } catch (error) {
    sqlite.close();
    throw error;
  }
  return { sqlite, db: drizzle({ client: sqlite, schema }) };
}

/**
 * `text_matches(text, words)` for a search's queries: 1 when the text matches the words typed,
 * normalised and joined with spaces, by the rule of search/word-match.ts, otherwise 0. SQLite's own
 * LIKE folds only A to Z, so it would miss "Łódź" for "łódź". Used in queries only, never in the
 * schema, so a copy of the database opens without it.
 */
function addTextMatches(sqlite: Sqlite): void {
  sqlite.function("text_matches", { deterministic: true }, (text: unknown, words: unknown) =>
    Number(
      typeof text === "string" && typeof words === "string" && textMatches(text, wordsOf(words)),
    ),
  );
}
