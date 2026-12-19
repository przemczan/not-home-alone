import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FileMapDownloadLock } from "./adapters/maps/map-download-lock.ts";
import { MapFileStore } from "./adapters/maps/map-file-store.ts";
import { sweepMapsFolder } from "./map-file-wiring.ts";

let folder: string;

beforeEach(async () => {
  folder = join(await mkdtemp(join(tmpdir(), "nothomealone-maps-")), "maps");
  await mkdir(folder);
});

afterEach(async () => {
  await rm(join(folder, ".."), { recursive: true, force: true });
});

describe("the maps folder's sweep at start", () => {
  it("deletes what a stopped download left", async () => {
    const left = join(folder, "map-3f2c8a5e-8d1b-4b7a-9c1e-2a4f6b8d0e12.pmtiles");
    await writeFile(left, "half a map");

    sweepMapsFolder(folder, new MapFileStore(folder));

    expect(existsSync(left)).toBe(false);
  });

  it("leaves the folder alone while the admin command's download holds the lock", async () => {
    const writing = join(folder, "map-3f2c8a5e-8d1b-4b7a-9c1e-2a4f6b8d0e12.pmtiles.part");
    await writeFile(writing, "a map on its way");
    const lock = new FileMapDownloadLock(folder).take();

    try {
      sweepMapsFolder(folder, new MapFileStore(folder));
      expect(existsSync(writing)).toBe(true);
    } finally {
      lock?.release();
    }
  });

  it("does nothing for a folder not made yet", () => {
    expect(() => {
      sweepMapsFolder(join(folder, "missing"), new MapFileStore(join(folder, "missing")));
    }).not.toThrow();
  });
});

describe("the map download's lock", () => {
  it("is held by one taker at a time, and the lock file survives the store's sweep", () => {
    const first = new FileMapDownloadLock(folder).take();
    expect(first).toBeDefined();
    expect(new FileMapDownloadLock(folder).take()).toBeUndefined();
    first?.release();

    new MapFileStore(folder).sweep();
    const again = new FileMapDownloadLock(folder).take();
    expect(again).toBeDefined();
    again?.release();
  });
});
