import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeMapSources } from "./modules/location/index.fixtures.ts";
import { wireMapFile, type MapArea } from "./modules/location/index.ts";
import { systemClock } from "./platform/clock.ts";
import type { Database } from "./platform/database/open.ts";
import { ensureInstanceFamily } from "./platform/family.ts";
import { dataPaths, type DataPaths } from "./platform/paths.ts";
import { commandOf, runCommand } from "./server-command-line.ts";
import { createServerCommands, type ServerCommands } from "./server-commands.ts";
import { unusedDiskSpace } from "./test-support/unused-disk-space.ts";
import {
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
  type TestFileStorage,
} from "./test-support/test-app.ts";

const GB = 1_000_000_000;
const downloadWorld = commandOf(["map-area", "--world", "--yes"]) ?? (() => "not a command");
const WORLD: MapArea = { region: null, world: true };

let database: Database;
let storage: TestFileStorage;
let paths: DataPaths;
let sources: FakeMapSources;
let commands: ServerCommands;

beforeEach(async () => {
  database = migratedDatabase();
  storage = await temporaryFileStorage(database);
  paths = dataPaths(storage.dataDir);
  sources = new FakeMapSources();
  commands = createServerCommands({
    database,
    familyId: ensureInstanceFamily(database.db),
    clock: systemClock,
    origin: "http://localhost:8470",
    files: storage.files,
    dataFolder: storage.dataDir,
    paths,
    release: "0.0.0-test",
    freeSpace: { availableBytes: () => Promise.resolve(100 * GB) },
    mapSources: sources,
    secretKey: new Uint8Array(32),
    defaultLanguage: "en",
    logger: silentLogger,
  });
});

afterEach(async () => {
  await storage.close();
  database.sqlite.close();
});

describe("the map-area command", () => {
  it("measures, downloads into <data>/maps/ and installs the map file", async () => {
    expect(commands.currentMapFile()).toBeUndefined();
    await expect(commands.measureMapArea(WORLD)).resolves.toMatchObject({
      bytes: sources.archive.byteLength,
      freeBytes: 100 * GB,
      buildDate: "2026-12-01",
    });

    const outcome = await runCommand(downloadWorld, commands);

    expect(outcome).toMatchObject({ exitCode: 0 });
    const installed = commands.currentMapFile();
    expect(installed).toMatchObject({ area: WORLD, bytes: sources.archive.byteLength });
    expect(existsSync(`${paths.maps}/map.json`)).toBe(true);
    // The measure's plan served the download.
    expect(sources.plans).toHaveLength(1);
  });

  it("is refused while the server's download runs, and runs once it ended", async () => {
    // The server's own downloads, on the same folder, as location.module.ts wires them.
    const server = wireMapFile({
      mapsFolder: paths.maps,
      diskSpace: unusedDiskSpace,
      clock: systemClock,
      log: silentLogger,
      sources,
    });
    const release = sources.hold();
    await server.downloads.start(WORLD);

    await expect(runCommand(downloadWorld, commands)).resolves.toEqual({
      exitCode: 1,
      stderr: "A map download is running already.",
    });
    release();
    await server.downloads.idle();

    await expect(runCommand(downloadWorld, commands)).resolves.toMatchObject({ exitCode: 0 });
  });

  it("refuses the server's download while its own runs", async () => {
    const server = wireMapFile({
      mapsFolder: paths.maps,
      diskSpace: unusedDiskSpace,
      clock: systemClock,
      log: silentLogger,
      sources,
    });
    const release = sources.hold();
    // The lock is taken before the download's first wait.
    const running = commands.downloadMapArea(WORLD, () => undefined);

    await expect(server.downloads.start(WORLD)).rejects.toThrow(
      "A map download is running already.",
    );
    release();
    await running;
  });
});
