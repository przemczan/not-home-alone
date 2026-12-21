import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCheckMigrationsCommand, UNKNOWN_MIGRATIONS_EXIT } from "./check-migrations-command.ts";
import { dataPaths } from "./platform/paths.ts";

let root: string;
let errors: string[];

function journal(tags: readonly string[]): string {
  return JSON.stringify({ entries: tags.map((tag, idx) => ({ idx, tag })) });
}

/** A data folder whose database has applied `tags`, and a release whose journal holds `known`. */
function setUp(applied: readonly string[], known: readonly string[]): void {
  const database = dataPaths(join(root, "data")).database;
  mkdirSync(join(database, ".."), { recursive: true });
  const sqlite = new BetterSqlite3(database);
  sqlite.exec("CREATE TABLE schema_migrations (tag TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)");
  const insert = sqlite.prepare("INSERT INTO schema_migrations (tag, applied_at) VALUES (?, 0)");
  for (const tag of applied) insert.run(tag);
  sqlite.close();
  mkdirSync(join(root, "drizzle/meta"), { recursive: true });
  writeFileSync(join(root, "drizzle/meta/_journal.json"), journal(known));
}

function check(args: readonly string[] = []): number {
  return runCheckMigrationsCommand(args, {
    environment: { DATA_DIR: join(root, "data"), LOG_LEVEL: "silent" },
    printError: (text) => errors.push(text),
    migrationsFolder: join(root, "drizzle"),
  });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nothomealone-check-migrations-"));
  errors = [];
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("check-migrations", () => {
  it("passes a database whose tags both journals know, and a missing database", () => {
    expect(check()).toBe(0);
    setUp(["0000_a"], ["0000_a", "0001_b"]);
    writeFileSync(join(root, "running.json"), journal(["0000_a"]));

    expect(check(["--running-journal", join(root, "running.json")])).toBe(0);
    expect(errors).toEqual([]);
  });

  it("refuses as migrations-missing when the new release lacks a tag", () => {
    setUp(["0000_a", "0001_renumbered"], ["0000_a", "0002_renumbered"]);

    expect(check()).toBe(UNKNOWN_MIGRATIONS_EXIT);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^migrations-missing: .*0001_renumbered.*service keeps running/);
  });

  it("refuses as rollback-unsafe when the running release's journal lacks a tag", () => {
    setUp(["0000_a", "0001_b"], ["0000_a", "0001_b"]);
    writeFileSync(join(root, "running.json"), journal(["0000_a"]));

    expect(check(["--running-journal", join(root, "running.json")])).toBe(UNKNOWN_MIGRATIONS_EXIT);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^rollback-unsafe: .*0001_b/);
  });
});
