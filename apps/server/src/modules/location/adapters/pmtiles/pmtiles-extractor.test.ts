import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { Compression, PMTiles, TileType, type DecompressFunc, type Source } from "pmtiles";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MapSourceChanged, MapSourceUnavailable } from "../../domain/errors.ts";
import type { MapBuild, TileBox } from "../../ports/map-file.ts";
import { PmtilesMapExtractor } from "./pmtiles-extractor.ts";
import {
  buildFixture,
  fakeArchiveServer,
  FIXTURE_MAX_ZOOM,
  FIXTURE_METADATA,
  fixtureTileContent,
  type FakeArchiveServer,
} from "./pmtiles.fixtures.ts";

const BUILD: MapBuild = { url: "https://build.example/20261218.pmtiles", buildDate: "2026-12-18" };
const USER_AGENT = "NotHomeAlone/1.2.3 (+https://github.com/przemczan/nothomealone)";
const fixture = buildFixture();

/** Central Europe and a box overlapping it, at different zooms. */
const BOXES: readonly TileBox[] = [
  { west: 14, south: 49, east: 24.2, north: 55, minZoom: 0, maxZoom: 7 },
  { west: 20, south: 52, east: 30, north: 56, minZoom: 3, maxZoom: 6 },
];

const WORLD: readonly TileBox[] = [
  {
    west: -180,
    south: -85.0511287,
    east: 180,
    north: 85.0511287,
    minZoom: 0,
    maxZoom: FIXTURE_MAX_ZOOM,
  },
];

let folder: string;
let server: FakeArchiveServer;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "nothomealone-pmtiles-"));
  server = fakeArchiveServer(fixture.bytes, BUILD.url);
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

function extractor(options: { maxRangeBytes?: number } = {}): PmtilesMapExtractor {
  return new PmtilesMapExtractor({
    version: "1.2.3",
    fetch: server.fetch,
    retryDelayMs: 1,
    ...options,
  });
}

interface TileBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/** The tiles of zoom z each box covers, worked out from its corners. */
function boundsAt(boxes: readonly TileBox[], z: number): TileBounds[] {
  const n = 2 ** z;
  const tileX = (lon: number): number => Math.min(n - 1, Math.floor(((lon + 180) / 360) * n));
  const tileY = (lat: number): number => {
    const r = (lat * Math.PI) / 180;
    return Math.min(n - 1, Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n));
  };
  return boxes
    .filter((box) => z >= box.minZoom && z <= box.maxZoom)
    .map((box) => ({
      minX: tileX(box.west),
      maxX: tileX(box.east),
      minY: tileY(box.north),
      maxY: tileY(box.south),
    }));
}

/**
 * Gunzips on the calling thread: the module's own decompress hops to the thread pool, a cost that
 * adds up over the thousands of tiles a check reads.
 */
const decompressAtOnce: DecompressFunc = (buffer, compression) => {
  if (compression !== Compression.Gzip) return Promise.resolve(buffer);
  return Promise.resolve(new Uint8Array(gunzipSync(new Uint8Array(buffer))).buffer);
};

/** The file read into memory once, so a check of many tiles doesn't read it tile by tile. */
async function withReader<T>(path: string, read: (reader: PMTiles) => Promise<T>): Promise<T> {
  const bytes = await readFile(path);
  const source: Source = {
    getKey: () => path,
    getBytes: (offset, length) =>
      Promise.resolve({ data: new Uint8Array(bytes.subarray(offset, offset + length)).buffer }),
  };
  return read(new PMTiles(source, undefined, decompressAtOnce));
}

type TileAddress = readonly [z: number, x: number, y: number];

const name = ([z, x, y]: TileAddress): string => `${String(z)}/${String(x)}/${String(y)}`;

/** Whether the reader answers the fixture's tile at z/x/y, or no tile when it isn't wanted. */
async function hasFixtureTile(
  reader: PMTiles,
  [z, x, y]: TileAddress,
  wanted: boolean,
): Promise<boolean> {
  const tile = await reader.getZxy(z, x, y);
  if (!wanted) return tile === undefined;
  // The reader answers tiles gunzipped.
  return tile !== undefined && Buffer.from(tile.data).toString() === fixtureTileContent(z, x, y);
}

/**
 * Every tile of zooms 0–7 of the file compared with the fixture's, present just when in the
 * boxes; answers how many are present.
 */
async function expectTilesOf(path: string, boxes: readonly TileBox[]): Promise<number> {
  const wrong: string[] = [];
  let present = 0;
  await withReader(path, async (reader) => {
    for (let z = 0; z <= FIXTURE_MAX_ZOOM; z++) {
      const bounds = boundsAt(boxes, z);
      for (let x = 0; x < 2 ** z; x++) {
        for (let y = 0; y < 2 ** z; y++) {
          const wanted = bounds.some(
            (box) => x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY,
          );
          if (wanted) present += 1;
          if (!(await hasFixtureTile(reader, [z, x, y], wanted))) wrong.push(name([z, x, y]));
        }
      }
    }
  });
  expect(wrong).toEqual([]);
  return present;
}

describe("the fixture", () => {
  it("is an archive the pmtiles reader reads, with leaf directories", async () => {
    const path = join(folder, "fixture.pmtiles");
    await writeFile(path, fixture.bytes);
    const header = await withReader(path, (reader) => reader.getHeader());
    expect(header.leafDirectoryLength).toBeGreaterThan(0);
    expect(header.numAddressedTiles).toBe(fixture.tileCount);
    expect(header.numTileEntries).toBeLessThan(fixture.tileCount);
    expect(header.numTileContents).toBeLessThan(header.numTileEntries);

    // A sample: the extractor's large cut checks every tile. Zooms 0–3 whole, and tiles of zooms
    // 6–7 across the leaf directories: corners, shared "ice" and "sea" tiles, and ones between.
    const sample: TileAddress[] = [
      [6, 0, 0],
      [6, 10, 1],
      [6, 31, 40],
      [6, 63, 63],
      [7, 0, 0],
      [7, 4, 100],
      [7, 33, 90],
      [7, 77, 13],
      [7, 127, 127],
    ];
    for (let z = 0; z <= 3; z++) {
      for (let x = 0; x < 2 ** z; x++) {
        for (let y = 0; y < 2 ** z; y++) sample.push([z, x, y]);
      }
    }
    const wrong = await withReader(path, async (reader) => {
      const missing: string[] = [];
      for (const address of sample) {
        if (!(await hasFixtureTile(reader, address, true))) missing.push(name(address));
      }
      return missing;
    });
    expect(wrong).toEqual([]);
  });
});

describe("PmtilesMapExtractor", () => {
  it("cuts the boxes into a file of exactly the planned size, tiles copied as they are", async () => {
    const maps = extractor();
    const plan = await maps.plan(BUILD, BOXES);
    const path = join(folder, "map.pmtiles");
    const progress: number[] = [];
    await maps.write(plan, path, (bytes) => progress.push(bytes));

    expect(plan.build).toBe(BUILD);
    expect((await stat(path)).size).toBe(plan.bytes);
    expect(progress.at(-1)).toBe(plan.bytes);
    expect(progress).toEqual(progress.toSorted((a, b) => a - b));
    expect(await readdir(folder)).toEqual(["map.pmtiles"]);

    const expectedTiles = await expectTilesOf(path, BOXES);
    const header = await withReader(path, (reader) => reader.getHeader());
    expect(header).toMatchObject({
      specVersion: 3,
      minZoom: 0,
      maxZoom: 7,
      tileCompression: Compression.Gzip,
      tileType: TileType.Mvt,
      internalCompression: Compression.Gzip,
      numAddressedTiles: expectedTiles,
      clustered: true,
      minLon: 14,
      minLat: 49,
      maxLon: 30,
      maxLat: 56,
      centerZoom: 0,
      centerLon: 22,
      centerLat: 52.5,
    });
    const metadata = await withReader(path, (reader) => reader.getMetadata());
    expect(metadata).toEqual({ ...FIXTURE_METADATA, bounds: "14,49,30,56" });
  });

  it("writes leaf directories, runs and shared tiles once when the cut is large", async () => {
    const maps = extractor({ maxRangeBytes: 64 * 1024 });
    const plan = await maps.plan(BUILD, WORLD);
    const path = join(folder, "world.pmtiles");
    await maps.write(plan, path, () => undefined);

    expect((await stat(path)).size).toBe(plan.bytes);
    expect(await expectTilesOf(path, WORLD)).toBe(fixture.tileCount);
    const header = await withReader(path, (reader) => reader.getHeader());
    expect(header.leafDirectoryLength).toBeGreaterThan(0);
    expect(header.rootDirectoryOffset + header.rootDirectoryLength).toBeLessThanOrEqual(16_384);
    expect(header.numTileEntries).toBeLessThan(header.numAddressedTiles);
    expect(header.numTileContents).toBeLessThan(header.numTileEntries);
    // The whole cut is the whole fixture, laid out the same way, so it is the same size.
    expect(plan.bytes).toBe(fixture.bytes.length);
  });

  it("reads only the leaf directories the boxes need", async () => {
    const small: TileBox[] = [
      { west: 20.9, south: 52.1, east: 21.1, north: 52.3, minZoom: 7, maxZoom: 7 },
    ];
    await extractor().plan(BUILD, small);
    // The first read (header and root), one leaf and the metadata.
    expect(server.requests).toHaveLength(3);
  });

  it("splits a run the boxes cut through and keeps only its part inside", async () => {
    // Zoom 6's top rows are one shared "ice" tile; take two columns of them.
    const boxes: TileBox[] = [{ west: 0, south: 84, east: 11, north: 85, minZoom: 6, maxZoom: 6 }];
    const maps = extractor();
    const plan = await maps.plan(BUILD, boxes);
    const path = join(folder, "ice.pmtiles");
    await maps.write(plan, path, () => undefined);
    const count = await expectTilesOf(path, boxes);
    const header = await withReader(path, (reader) => reader.getHeader());
    expect(header.numAddressedTiles).toBe(count);
    expect(header.numTileContents).toBe(1);
  });

  it("sends its User-Agent with every request and pins the build by its ETag", async () => {
    const maps = extractor({ maxRangeBytes: 8 * 1024 });
    const plan = await maps.plan(BUILD, BOXES);
    await maps.write(plan, join(folder, "map.pmtiles"), () => undefined);
    expect(server.requests.length).toBeGreaterThan(4);
    for (const request of server.requests) {
      expect(request.headers.get("User-Agent")).toBe(USER_AGENT);
    }
    for (const request of server.requests.slice(1)) {
      expect(request.headers.get("If-Match")).toBe('"build-1"');
    }
  });

  it("throws MapSourceChanged when the build changes during the download, leaving nothing", async () => {
    const maps = extractor({ maxRangeBytes: 8 * 1024 });
    const plan = await maps.plan(BUILD, BOXES);
    const planRequests = server.requests.length;
    server.beforeAnswer = (count) => {
      if (count === planRequests + 3) server.etag = '"build-2"';
    };
    const path = join(folder, "map.pmtiles");
    await expect(maps.write(plan, path, () => undefined)).rejects.toBeInstanceOf(MapSourceChanged);
    expect(await readdir(folder)).toEqual([]);
  });

  it("throws MapSourceChanged when an answer comes with another ETag", async () => {
    // A server, or a cache on the way, that ignores If-Match.
    const ignoringIfMatch: typeof fetch = (input, init) => {
      const headers = new Headers(init?.headers);
      headers.delete("If-Match");
      return server.fetch(input, { ...init, headers });
    };
    const maps = new PmtilesMapExtractor({ version: "1.2.3", fetch: ignoringIfMatch });
    const plan = await maps.plan(BUILD, BOXES);
    server.etag = '"build-2"';
    const path = join(folder, "map.pmtiles");
    await expect(maps.write(plan, path, () => undefined)).rejects.toBeInstanceOf(MapSourceChanged);
    expect(await readdir(folder)).toEqual([]);
  });

  it("retries a failing request", async () => {
    const maps = extractor();
    const plan = await maps.plan(BUILD, BOXES);
    server.failures = [503, 502];
    const path = join(folder, "map.pmtiles");
    await maps.write(plan, path, () => undefined);
    expect((await stat(path)).size).toBe(plan.bytes);
  });

  it("throws MapSourceUnavailable when the build keeps failing, leaving nothing", async () => {
    const maps = extractor({ maxRangeBytes: 8 * 1024 });
    const plan = await maps.plan(BUILD, BOXES);
    server.failures = Array.from({ length: 100 }, () => 503);
    const path = join(folder, "map.pmtiles");
    await expect(maps.write(plan, path, () => undefined)).rejects.toBeInstanceOf(
      MapSourceUnavailable,
    );
    expect(await readdir(folder)).toEqual([]);
  });

  it("throws MapSourceUnavailable when the build can't be planned", async () => {
    server.failures = [404];
    await expect(extractor().plan(BUILD, BOXES)).rejects.toBeInstanceOf(MapSourceUnavailable);
    await expect(
      extractor().plan({ ...BUILD, url: "https://build.example/missing.pmtiles" }, BOXES),
    ).rejects.toBeInstanceOf(MapSourceUnavailable);
  });

  it("refuses a path a file is at already, and leaves that file", async () => {
    const maps = extractor();
    const plan = await maps.plan(BUILD, BOXES);
    const path = join(folder, "map.pmtiles");
    await writeFile(path, "the map serving now");
    await expect(maps.write(plan, path, () => undefined)).rejects.toThrow(/already/);
    expect(await readdir(folder)).toEqual(["map.pmtiles"]);
    expect((await stat(path)).size).toBe("the map serving now".length);
  });

  it("refuses a plan it didn't make", async () => {
    await expect(
      extractor().write({ build: BUILD, bytes: 1 }, join(folder, "map.pmtiles"), () => undefined),
    ).rejects.toThrow(/plan/);
  });

  it("refuses an area with no tiles in the build", async () => {
    const above: TileBox[] = [{ west: 0, south: 0, east: 1, north: 1, minZoom: 9, maxZoom: 12 }];
    await expect(extractor().plan(BUILD, above)).rejects.toBeInstanceOf(MapSourceUnavailable);
  });
});
