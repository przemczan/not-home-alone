import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pino } from "pino";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dataPaths, ensureDataFolders, type DataPaths } from "../paths.ts";
import { migrate, MigrationError, prepareDatabase } from "./migrate.ts";
import { IN_MEMORY, openDatabase, type Database } from "./open.ts";

const logger = pino({ level: "silent" });
const migrationsFolder = new URL("../../../drizzle/", import.meta.url).pathname;

function tables(database: Database): string[] {
  return database.sqlite
    .prepare<[], { name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    )
    .all()
    .map((row) => row.name);
}

function appliedTags(database: Database): string[] {
  return database.sqlite
    .prepare<[], { tag: string }>("SELECT tag FROM schema_migrations ORDER BY tag")
    .all()
    .map((row) => row.tag);
}

/** Writes a drizzle-kit-like migrations folder holding the given migrations, in order. */
async function writeMigrations(folder: string, migrations: Record<string, string>): Promise<void> {
  await mkdir(join(folder, "meta"), { recursive: true });
  const entries = Object.keys(migrations).map((tag, idx) => ({
    idx,
    tag,
    when: idx,
    breakpoints: true,
  }));
  await writeFile(join(folder, "meta", "_journal.json"), JSON.stringify({ entries }));
  for (const [tag, sql] of Object.entries(migrations)) {
    await writeFile(join(folder, `${tag}.sql`), sql);
  }
}

describe("migrate", () => {
  it("creates the tables on a fresh database, then applies nothing", () => {
    const database = openDatabase(IN_MEMORY);
    const options = { migrationsFolder, backupsFolder: "/nonexistent", logger };
    expect(migrate(database, options)).toEqual({
      applied: [
        "0000_families",
        "0001_accounts",
        "0002_module_switches",
        "0003_shopping_list",
        "0004_files",
        "0005_uploads",
        "0006_audit_log",
        "0007_session_lifetimes",
        "0008_members_and_invitations",
      ],
      snapshot: undefined,
    });
    expect(tables(database)).toEqual(
      expect.arrayContaining([
        "families",
        "files",
        "file_deletions",
        "file_settings",
        "uploads",
        "audit_log",
        "security_settings",
        "invitations",
      ]),
    );
    expect(migrate(database, options).applied).toEqual([]);
    expect(appliedTags(database)).toEqual([
      "0000_families",
      "0001_accounts",
      "0002_module_switches",
      "0003_shopping_list",
      "0004_files",
      "0005_uploads",
      "0006_audit_log",
      "0007_session_lifetimes",
      "0008_members_and_invitations",
    ]);
    database.sqlite.close();
  });

  describe("on a file database", () => {
    let root: string;
    let paths: DataPaths;
    beforeEach(async () => {
      root = await mkdtemp(join(tmpdir(), "nothomealone-migrate-"));
      paths = dataPaths(join(root, "data"));
      ensureDataFolders(paths);
    });
    afterEach(async () => {
      await rm(root, { recursive: true, force: true });
    });

    const good = "CREATE TABLE `good` (`id` text PRIMARY KEY NOT NULL);";
    const bad =
      "CREATE TABLE `partial` (`id` text);\n--> statement-breakpoint\nINSERT INTO `missing` VALUES (1);";

    it("rolls a failed migration back, keeps the ones before it and leaves a snapshot", async () => {
      const folder = join(root, "migrations");
      await writeMigrations(folder, { "0000_good": good, "0001_bad": bad });
      const database = openDatabase(paths.database);
      let error: unknown;
      try {
        migrate(database, { migrationsFolder: folder, backupsFolder: paths.backups, logger });
      } catch (thrown) {
        error = thrown;
      }

      expect(error).toBeInstanceOf(MigrationError);
      expect(error).toMatchObject({
        tag: "0001_bad",
        message: "Migration 0001_bad failed and was rolled back: no such table: missing",
      });
      expect(tables(database)).toEqual(["good", "schema_migrations"]);
      expect(appliedTags(database)).toEqual(["0000_good"]);
      expect(database.sqlite.pragma("foreign_keys", { simple: true })).toBe(1);
      expect(await readdir(paths.backups)).toEqual([
        expect.stringMatching(/^pre-migration-\d{8}T\d{9}Z\.sqlite$/),
      ]);
      database.sqlite.close();
    });

    it("refuses a migration that leaves a dangling foreign key", async () => {
      const folder = join(root, "migrations");
      await writeMigrations(folder, {
        "0000_parent": "CREATE TABLE `parent` (`id` text PRIMARY KEY NOT NULL);",
        "0001_child":
          "CREATE TABLE `child` (`parent_id` text NOT NULL REFERENCES `parent`(`id`));\n--> statement-breakpoint\nINSERT INTO `child` VALUES ('nobody');",
      });
      const database = openDatabase(paths.database);
      expect(() =>
        migrate(database, { migrationsFolder: folder, backupsFolder: paths.backups, logger }),
      ).toThrow(/0001_child/);
      expect(tables(database)).not.toContain("child");
      database.sqlite.close();
    });

    it("keeps only the newest snapshot after a successful run", async () => {
      const folder = join(root, "migrations");
      await writeMigrations(folder, { "0000_good": good });
      const database = openDatabase(paths.database);
      const options = { migrationsFolder: folder, backupsFolder: paths.backups, logger };
      const first = migrate(database, { ...options, now: () => new Date("2026-01-01T00:00:00Z") });
      await writeMigrations(folder, {
        "0000_good": good,
        "0001_more": "CREATE TABLE `more` (`id` text);",
      });
      const second = migrate(database, { ...options, now: () => new Date("2026-02-01T00:00:00Z") });

      expect(first.snapshot).toBe(join(paths.backups, "pre-migration-20260101T000000000Z.sqlite"));
      expect(second.applied).toEqual(["0001_more"]);
      expect(await readdir(paths.backups)).toEqual(["pre-migration-20260201T000000000Z.sqlite"]);
      database.sqlite.close();
    });

    it("upgrades a database the previous release left, keeping its rows", async () => {
      const tags = (await readdir(migrationsFolder))
        .filter((file) => file.endsWith(".sql"))
        .map((file) => file.slice(0, -".sql".length))
        .toSorted();
      const newest = tags.at(-1);
      const previousRelease = join(root, "previous-release");
      const previousMigrations: Record<string, string> = {};
      for (const tag of tags.slice(0, -1)) {
        previousMigrations[tag] = await readFile(join(migrationsFolder, `${tag}.sql`), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, {
        migrationsFolder: previousRelease,
        backupsFolder: paths.backups,
        logger,
      });
      database.sqlite.prepare("INSERT INTO families (id, created_at) VALUES ('family', 0)").run();

      const upgrade = migrate(database, { migrationsFolder, backupsFolder: paths.backups, logger });

      expect(upgrade.applied).toEqual([newest]);
      expect(appliedTags(database)).toEqual(tags);
      expect(database.sqlite.prepare("SELECT id FROM families").all()).toEqual([{ id: "family" }]);
      database.sqlite.close();
    });

    it("makes the sessions signed in before session lifetimes own-device ones", async () => {
      const before = "0007_session_lifetimes";
      const previousRelease = join(root, "before-session-lifetimes");
      const previousMigrations: Record<string, string> = {};
      for (const file of await readdir(migrationsFolder)) {
        const tag = file.slice(0, -".sql".length);
        if (!file.endsWith(".sql") || tag >= before) continue;
        previousMigrations[tag] = await readFile(join(migrationsFolder, file), "utf8");
      }
      await writeMigrations(previousRelease, previousMigrations);
      const database = openDatabase(paths.database);
      migrate(database, {
        migrationsFolder: previousRelease,
        backupsFolder: paths.backups,
        logger,
      });
      database.sqlite.exec(`
        INSERT INTO families (id, created_at) VALUES ('family', 0);
        INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at)
          VALUES ('member', 'family', 'ola', 'Ola', 'parent', 1, 0);
        INSERT INTO sessions (id, family_id, member_id, token_hash, created_at, last_used_at,
          recent_sign_in_at) VALUES ('session', 'family', 'member', x'00', 0, 0, 0);
        INSERT INTO security_settings (family_id, audit_retention_days,
          sign_in_failures_per_minute, sign_in_failures_per_hour, changed_at, changed_by_member_id)
          VALUES ('family', 90, 30, 100, 0, 'member');
      `);

      migrate(database, { migrationsFolder, backupsFolder: paths.backups, logger });

      expect(
        database.sqlite.prepare("SELECT shared_device, user_agent, ip FROM sessions").all(),
      ).toEqual([{ shared_device: 0, user_agent: null, ip: null }]);
      expect(
        database.sqlite
          .prepare(
            "SELECT own_idle_minutes, own_max_minutes, shared_idle_minutes, shared_max_minutes FROM security_settings",
          )
          .all(),
      ).toEqual([
        {
          own_idle_minutes: 43_200,
          own_max_minutes: 259_200,
          shared_idle_minutes: 60,
          shared_max_minutes: 720,
        },
      ]);
      database.sqlite.close();
    });

    it("prepares the real database for the server", () => {
      const database = prepareDatabase(paths, { migrationsFolder, logger });
      expect(tables(database)).toContain("families");
      expect(database.sqlite.pragma("journal_mode", { simple: true })).toBe("wal");
      database.sqlite.close();
    });
  });
});
