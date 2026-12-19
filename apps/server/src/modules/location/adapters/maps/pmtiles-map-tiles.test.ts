import { mkdtemp, rm, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { Compression } from "pmtiles";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NoMapFile } from "../../domain/errors.ts";
import {
  buildArchive,
  buildFixture,
  FIXTURE_MAX_ZOOM,
  fixtureTile,
} from "../pmtiles/pmtiles.fixtures.ts";
import { installMapFile } from "./map-file.fixtures.ts";
import { MapFileStore } from "./map-file-store.ts";
import { PmtilesMapTiles } from "./pmtiles-map-tiles.ts";

describe("PmtilesMapTiles", () => {
  let dataDir: string;
  let store: MapFileStore;
  let now: number;
  let tiles: PmtilesMapTiles;
  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), "nothomealone-map-tiles-"));
    store = new MapFileStore(join(dataDir, "maps"));
    now = 1_000_000;
    tiles = new PmtilesMapTiles(store, { now: () => now });
  });
  afterEach(async () => {
    await tiles.close();
    await rm(dataDir, { recursive: true, force: true });
  });

  it("has no zooms and refuses tiles while there is no map file", async () => {
    expect(await tiles.maxZoom()).toBeUndefined();
    expect(await tiles.zooms()).toBeUndefined();
    await expect(tiles.tile(0, 0, 0)).rejects.toBeInstanceOf(NoMapFile);
  });

  it("gives every tile's bytes as stored, through the root and the leaf directories", async () => {
    // 21,845 tiles: the fixture's directories need leaves.
    await installMapFile(store, buildFixture().bytes);

    expect(await tiles.zooms()).toEqual({ minZoom: 0, maxZoom: FIXTURE_MAX_ZOOM });
    for (const [z, x, y] of [
      [0, 0, 0],
      [3, 5, 2],
      [6, 10, 1],
      [6, 63, 63],
      [7, 0, 0],
      [7, 4, 100],
      [7, 127, 127],
      [7, 33, 90],
    ] as const) {
      const tile = await tiles.tile(z, x, y);
      expect(tile?.compression).toBe("gzip");
      expect(Buffer.from(tile?.bytes ?? [])).toEqual(fixtureTile(z, x, y));
    }
  });

  it("has no tile past the file's zooms, outside the grid, or where the file has none", async () => {
    const roads = gzipSync("roads");
    await installMapFile(
      store,
      buildArchive([
        { z: 10, x: 571, y: 335, bytes: roads },
        { z: 12, x: 2287, y: 1342, bytes: roads },
      ]).bytes,
    );

    expect(await tiles.zooms()).toEqual({ minZoom: 10, maxZoom: 12 });
    expect(await tiles.tile(12, 2287, 1342)).toEqual({
      bytes: new Uint8Array(roads),
      compression: "gzip",
    });
    expect(await tiles.tile(12, 2287, 1343)).toBeUndefined();
    expect(await tiles.tile(11, 1143, 671)).toBeUndefined();
    expect(await tiles.tile(13, 4574, 2684)).toBeUndefined();
    expect(await tiles.tile(9, 285, 167)).toBeUndefined();
    expect(await tiles.tile(10, 1024, 0)).toBeUndefined();
  });

  it("tells uncompressed tiles apart", async () => {
    const raw = Buffer.from("raw tile");
    await installMapFile(
      store,
      buildArchive([{ z: 0, x: 0, y: 0, bytes: raw }], { tileCompression: Compression.None }).bytes,
    );
    expect(await tiles.tile(0, 0, 0)).toEqual({ bytes: new Uint8Array(raw), compression: "none" });
  });

  it("answers no map file when map.json names a file that's gone", async () => {
    const record = await installMapFile(store, buildFixture().bytes);
    await unlink(store.pathOf(record.fileName));
    await expect(tiles.tile(0, 0, 0)).rejects.toBeInstanceOf(NoMapFile);
  });

  it("serves a new map file within a second of its install, and at once after reload()", async () => {
    const first = gzipSync("first");
    const second = gzipSync("second");
    await installMapFile(store, buildArchive([{ z: 0, x: 0, y: 0, bytes: first }]).bytes);
    expect(Buffer.from((await tiles.tile(0, 0, 0))?.bytes ?? [])).toEqual(first);

    await installMapFile(store, buildArchive([{ z: 0, x: 0, y: 0, bytes: second }]).bytes);
    // The old file is deleted, but still open: it serves until map.json is read again.
    expect(Buffer.from((await tiles.tile(0, 0, 0))?.bytes ?? [])).toEqual(first);
    now += 1_000;
    expect(Buffer.from((await tiles.tile(0, 0, 0))?.bytes ?? [])).toEqual(second);

    const third = gzipSync("third");
    await installMapFile(store, buildArchive([{ z: 1, x: 1, y: 1, bytes: third }]).bytes);
    tiles.reload();
    expect(await tiles.zooms()).toEqual({ minZoom: 1, maxZoom: 1 });
    expect(Buffer.from((await tiles.tile(1, 1, 1))?.bytes ?? [])).toEqual(third);
  });

  it("finishes the reads on the old file while the new one is opened", async () => {
    const fixture = buildFixture().bytes;
    await installMapFile(store, fixture);
    await tiles.tile(0, 0, 0);
    const reads = Array.from({ length: 50 }, (_, index) => tiles.tile(7, index, index));
    await installMapFile(store, fixture);
    tiles.reload();
    const after = Array.from({ length: 50 }, (_, index) => tiles.tile(7, index, 127 - index));
    const answered = await Promise.all([...reads, ...after]);
    expect(answered.every((tile) => tile !== undefined)).toBe(true);
    expect(Buffer.from(answered[3]?.bytes ?? [])).toEqual(fixtureTile(7, 3, 3));
  });
});
