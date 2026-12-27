import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openServerCommands } from "./open-server-commands.ts";
import { writeArchive } from "./platform/backups/archive.ts";
import { DEFAULT_BACKUP_RETENTION } from "./platform/backups/backup-retention-store.ts";
import type { Snapshot } from "./platform/backups/backup-types.ts";
import { loadConfig } from "./platform/config.ts";
import { takeInstanceLock } from "./platform/instance-lock.ts";
import { dataPaths, type DataPaths } from "./platform/paths.ts";
import { runRestoreCommand, type RestoreCommandOptions } from "./restore-command.ts";
import { migrationsFolder, silentLogger } from "./test-support/test-app.ts";

const KEY_A = Buffer.alloc(32, 1);
const KEY_B = Buffer.alloc(32, 2);

let root: string;
let dataDir: string;
let paths: DataPaths;
let environment: Record<string, string>;
let printed: string[];
let errors: string[];

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "nothomealone-restore-command-"));
  dataDir = join(root, "data");
  paths = dataPaths(dataDir);
  environment = { DATA_DIR: dataDir, LOG_LEVEL: "silent" };
  printed = [];
  errors = [];
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function options(overrides: Partial<RestoreCommandOptions> = {}): RestoreCommandOptions {
  return {
    environment,
    workingFolder: root,
    isRoot: false,
    hasSystemd: false,
    print: (text) => printed.push(text),
    printError: (text) => errors.push(text),
    migrationsFolder,
    ...overrides,
  };
}

/** Opens the data as the commands do, names the family, and takes a `manual` snapshot. */
async function dataWithSnapshot(name: string): Promise<Snapshot> {
  const opened = openServerCommands({
    config: loadConfig(environment),
    paths,
    environment,
    migrationsFolder,
    logger: silentLogger,
  });
  try {
    setFamilyName(name);
    return await opened.commands.backup("manual");
  } finally {
    await opened.close();
  }
}

function setFamilyName(name: string): void {
  const sqlite = new BetterSqlite3(paths.database);
  try {
    sqlite.prepare("UPDATE families SET name = ?").run(name);
  } finally {
    sqlite.close();
  }
}

function familyName(): unknown {
  const sqlite = new BetterSqlite3(paths.database, { readonly: true });
  try {
    return sqlite.prepare("SELECT name FROM families").pluck().get();
  } finally {
    sqlite.close();
  }
}

describe("runRestoreCommand", () => {
  it("answers 2 with the usage when no source is given", async () => {
    expect(await runRestoreCommand([], options())).toBe(2);
    expect(errors).toEqual([expect.stringMatching(/^Usage: .*restore </)]);
    expect(printed).toEqual([]);
    expect(existsSync(dataDir)).toBe(false);
  });

  it("answers 2 for more than one source", async () => {
    expect(await runRestoreCommand(["a.tar", "b.tar"], options())).toBe(2);
    expect(errors).toEqual([expect.stringMatching(/^Usage: /)]);
  });

  it("refuses root without systemd, touching nothing", async () => {
    expect(await runRestoreCommand(["a.tar"], options({ isRoot: true }))).toBe(1);
    expect(errors).toEqual([expect.stringContaining("run restore as the service user")]);
    expect(existsSync(dataDir)).toBe(false);
  });

  it("runs the root step as root on a systemd host, answering its exit code", async () => {
    const sources: string[] = [];
    const code = await runRestoreCommand(
      ["daily-20261212T020000000Z"],
      options({
        isRoot: true,
        hasSystemd: true,
        restoreOnHost: (source) => {
          sources.push(source);
          return Promise.resolve(3);
        },
      }),
    );

    expect(code).toBe(3);
    expect(sources).toEqual(["daily-20261212T020000000Z"]);
    expect(existsSync(dataDir)).toBe(false);
  });

  it("refuses while a server holds the data volume's lock, changing nothing", async () => {
    const snapshot = await dataWithSnapshot("Before");
    setFamilyName("Current");
    const lock = takeInstanceLock(paths);
    try {
      expect(await runRestoreCommand([snapshot.name], options())).toBe(1);
    } finally {
      lock.release();
    }

    expect(errors).toEqual([expect.stringMatching(/is using .*; stop it before restoring$/)]);
    expect(familyName()).toBe("Current");
    expect(
      (await readdir(paths.backups)).filter((name) => name.startsWith("pre-restore-")),
    ).toEqual([]);
  });

  it("restores a snapshot by name and prints where it came from and where the old data is", async () => {
    const snapshot = await dataWithSnapshot("Before");
    setFamilyName("Current");

    expect(await runRestoreCommand([snapshot.name], options())).toBe(0);

    expect(errors).toEqual([]);
    const preRestore = (await readdir(paths.backups)).filter((name) =>
      name.startsWith("pre-restore-"),
    );
    expect(preRestore).toHaveLength(1);
    expect(printed).toEqual([
      `Restored from ${snapshot.path}. The data before the restore is kept as ${join(paths.backups, preRestore[0] ?? "")}.`,
    ]);
    expect(familyName()).toBe("Before");
    expect(existsSync(paths.restoreMarker)).toBe(false);
    // The lock is free again: a server can start.
    takeInstanceLock(paths).release();
  });

  it("says how many connections the backup brought back, leaving out the ended ones", async () => {
    const snapshot = await dataWithSnapshot("Before");
    const sqlite = new BetterSqlite3(join(snapshot.path, "nothomealone.sqlite"));
    // The restore only counts them, so the family and the admin who made them can be missing.
    sqlite.pragma("foreign_keys = OFF");
    const insert = sqlite.prepare(
      "INSERT INTO connections (id, family_id, kind, name, made_by, created_at, ended_at) VALUES (?, 'family', 'integration-session', 'Home Assistant', 'admin', 0, ?)",
    );
    insert.run("live", null);
    insert.run("ended", 1);
    sqlite.close();

    expect(await runRestoreCommand([snapshot.name], options())).toBe(0);
    expect(printed[0]).toContain("The backup's connections (1) are back");
    expect(printed[0]).toContain("/settings/integrations");
  });

  it("prints a refusal and answers 1, leaving the data", async () => {
    await dataWithSnapshot("Before");
    setFamilyName("Current");

    expect(await runRestoreCommand(["missing.tar"], options())).toBe(1);

    expect(errors).toEqual([`${join(root, "missing.tar")} doesn't exist`]);
    expect(familyName()).toBe("Current");
  });

  it("names restored-secret.key when the archive's key differs from the credential", async () => {
    const credentials = join(root, "credentials");
    await mkdir(credentials);
    await writeFile(join(credentials, "secret.key"), KEY_A, { mode: 0o400 });
    environment = { ...environment, CREDENTIALS_DIRECTORY: credentials };
    const snapshot = await dataWithSnapshot("Before");
    const target = join(root, "target");
    await mkdir(target);
    const archive = await writeArchive(
      {
        targets: { check: () => Promise.resolve(undefined) },
        secretKey: KEY_B,
        release: "0.0.0-test",
        retention: () => DEFAULT_BACKUP_RETENTION,
        logger: silentLogger,
      },
      { folder: target, device: 1, changedAt: snapshot.takenAt },
      snapshot,
    );

    expect(await runRestoreCommand([join("target", archive.name)], options())).toBe(0);

    const pending = join(dataDir, "restored-secret.key");
    expect(printed).toHaveLength(1);
    expect(printed[0]?.startsWith(`Restored from ${archive.path}. `)).toBe(true);
    expect(printed[0]).toContain(`replace that secret with ${pending} before starting the server`);
    expect(await readFile(pending)).toEqual(KEY_B);
    expect(await readFile(join(credentials, "secret.key"))).toEqual(KEY_A);
  });
});
