import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startServer, type ServerHandle } from "./main.ts";
import { DataInUseError, takeInstanceLock } from "./platform/instance-lock.ts";
import { dataPaths } from "./platform/paths.ts";

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const address = probe.address();
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  if (address === null || typeof address === "string") throw new Error("No port was given");
  return address.port;
}

function appliedMigrations(databaseFile: string): number {
  const sqlite = new BetterSqlite3(databaseFile, { readonly: true });
  try {
    return (
      sqlite.prepare<[], { count: number }>("SELECT count(*) AS count FROM schema_migrations").get()
        ?.count ?? 0
    );
  } finally {
    sqlite.close();
  }
}

describe("startServer", () => {
  let dataDir: string;
  let server: ServerHandle | undefined;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), "nothomealone-start-"));
  });

  afterEach(async () => {
    await server?.close();
    server = undefined;
    await rm(dataDir, { recursive: true, force: true });
  });

  it("reports ready once the migrations have run and it is listening", async () => {
    const port = await freePort();
    const seenWhenReady: { migrations: number; health: number }[] = [];

    server = await startServer(
      { DATA_DIR: dataDir, LISTEN_PORT: String(port), LOG_LEVEL: "silent" },
      {
        webRoot: null,
        async notifyReady() {
          const health = await fetch(`http://127.0.0.1:${String(port)}/api/v1/health`);
          seenWhenReady.push({
            migrations: appliedMigrations(dataPaths(dataDir).database),
            health: health.status,
          });
        },
      },
    );

    expect(seenWhenReady).toHaveLength(1);
    expect(seenWhenReady[0]?.migrations).toBeGreaterThan(0);
    expect(seenWhenReady[0]?.health).toBe(200);
  });

  it("sweeps the file storage before it listens", async () => {
    const port = await freePort();
    const { filesIncoming } = dataPaths(dataDir);
    await mkdir(filesIncoming, { recursive: true });
    await writeFile(join(filesIncoming, "6f1c2a1e-7d0b-4c47-9a35-0d5b1f0c2e11"), "half an upload");

    server = await startServer(
      { DATA_DIR: dataDir, LISTEN_PORT: String(port), LOG_LEVEL: "silent" },
      { webRoot: null, notifyReady: async () => undefined },
    );

    expect(await readdir(filesIncoming)).toEqual([]);
  });

  it("does not report ready when it can't start", async () => {
    const port = await freePort();
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(port, "127.0.0.1", resolve));
    let reportedReady = false;

    try {
      await expect(
        startServer(
          { DATA_DIR: dataDir, LISTEN_PORT: String(port), LOG_LEVEL: "silent" },
          {
            webRoot: null,
            async notifyReady() {
              reportedReady = true;
            },
          },
        ),
      ).rejects.toThrow(/EADDRINUSE/);
    } finally {
      await new Promise<void>((resolve) => blocker.close(() => resolve()));
    }
    expect(reportedReady).toBe(false);
    // The failed start let go of the data volume.
    takeInstanceLock(dataPaths(dataDir)).release();
  });

  it("refuses to start while a restore holds the data volume's lock, touching nothing", async () => {
    const lock = takeInstanceLock(dataPaths(dataDir));
    try {
      await expect(
        startServer(
          { DATA_DIR: dataDir, LISTEN_PORT: String(await freePort()), LOG_LEVEL: "silent" },
          { webRoot: null, notifyReady: async () => undefined },
        ),
      ).rejects.toThrow(DataInUseError);
    } finally {
      lock.release();
    }
    expect(await readdir(dataDir)).toEqual(["nothomealone.lock"]);
  });

  it("refuses to start on a restore that was interrupted", async () => {
    const source = "/mnt/usb/nothomealone-20261212T020000000Z.tar";
    await writeFile(dataPaths(dataDir).restoreMarker, `${source}\n`);

    await expect(
      startServer(
        { DATA_DIR: dataDir, LISTEN_PORT: String(await freePort()), LOG_LEVEL: "silent" },
        { webRoot: null, notifyReady: async () => undefined },
      ),
    ).rejects.toThrow(`A restore was interrupted; run restore ${source} again`);
    takeInstanceLock(dataPaths(dataDir)).release();
  });

  describe("with the key given as a credential", () => {
    let credentials: string;
    let restoredKey: string;

    beforeEach(async () => {
      restoredKey = join(dataDir, "restored-secret.key");
      credentials = join(dataDir, "credentials");
      await mkdir(credentials);
      await writeFile(join(credentials, "secret.key"), randomBytes(32));
    });

    it("refuses to start while a restore left a differing key in the data folder", async () => {
      await writeFile(restoredKey, randomBytes(32), { mode: 0o600 });

      await expect(
        startServer(
          {
            DATA_DIR: dataDir,
            CREDENTIALS_DIRECTORY: credentials,
            LISTEN_PORT: String(await freePort()),
            LOG_LEVEL: "silent",
          },
          { webRoot: null, notifyReady: async () => undefined },
        ),
      ).rejects.toThrow(`A restore left the backup's secret key as ${restoredKey}`);
      takeInstanceLock(dataPaths(dataDir)).release();
    });

    it("starts and removes the restored key once it is the credential", async () => {
      await copyFile(join(credentials, "secret.key"), restoredKey);

      server = await startServer(
        {
          DATA_DIR: dataDir,
          CREDENTIALS_DIRECTORY: credentials,
          LISTEN_PORT: String(await freePort()),
          LOG_LEVEL: "silent",
        },
        { webRoot: null, notifyReady: async () => undefined },
      );

      expect(existsSync(restoredKey)).toBe(false);
    });
  });

  it("holds the data volume's lock until it closes", async () => {
    const paths = dataPaths(dataDir);
    server = await startServer(
      { DATA_DIR: dataDir, LISTEN_PORT: String(await freePort()), LOG_LEVEL: "silent" },
      { webRoot: null, notifyReady: async () => undefined },
    );
    expect(() => takeInstanceLock(paths)).toThrow(DataInUseError);

    await server.close();
    server = undefined;

    takeInstanceLock(paths).release();
  });
});
