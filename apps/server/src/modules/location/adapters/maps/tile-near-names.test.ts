import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { NoMapFile } from "../../domain/errors.ts";
import type { MapTiles, StoredTile } from "../../ports/map-file.ts";
import { TileNearNames } from "./tile-near-names.ts";
import { tileUnder, vectorTile, type TestFeature } from "./vector-tile.fixtures.ts";

// Marszałkowska in Warsaw. 0.001° of latitude is about 111 m; 0.001° of longitude about 68 m here.
const LATITUDE = 52.2297;
const LONGITUDE = 21.0122;
const point = { latitude: LATITUDE, longitude: LONGITUDE };

/** An east–west road `metresNorth` of the point (south when negative). */
function road(name: string, metresNorth: number, kind = "major_road"): TestFeature {
  const latitude = LATITUDE + metresNorth / 111_195;
  return {
    properties: { kind, name },
    line: [
      [latitude, LONGITUDE - 0.002],
      [latitude, LONGITUDE + 0.002],
    ],
  };
}

/** A place label `metresNorth` of the point. */
function place(name: string, kind: string, metresNorth: number): TestFeature {
  return { properties: { kind, name }, point: [LATITUDE + metresNorth / 111_195, LONGITUDE] };
}

type Layers = Readonly<Record<string, readonly TestFeature[]>>;

/** A map file up to `maxZoom` holding the given tiles under the point, by zoom. */
function mapFile(
  maxZoom: number,
  tilesByZoom: Readonly<Record<number, Layers>>,
  compression: StoredTile["compression"] = "none",
): MapTiles & { readonly read: string[] } {
  const read: string[] = [];
  const stored = new Map<string, StoredTile>();
  for (const [zoom, layers] of Object.entries(tilesByZoom)) {
    const at = tileUnder(LATITUDE, LONGITUDE, Number(zoom));
    const bytes = vectorTile(at, layers);
    stored.set(`${at.z}/${at.x}/${at.y}`, {
      bytes: compression === "gzip" ? gzipSync(bytes) : bytes,
      compression,
    });
  }
  return {
    read,
    maxZoom: async () => maxZoom,
    tile: async (z, x, y) => {
      read.push(`${z}/${x}/${y}`);
      return stored.get(`${z}/${x}/${y}`);
    },
  };
}

describe("TileNearNames", () => {
  it("names the nearest named road and the nearest neighbourhood over a town", async () => {
    const tiles = mapFile(15, {
      15: {
        roads: [
          road("Krucza", 60),
          road("Marszałkowska", -20),
          { ...road("", 5), properties: { kind: "minor_road" } },
          road("Tunel Średnicowy", 2, "rail"),
        ],
        places: [place("Warszawa", "locality", 100), place("Śródmieście", "neighbourhood", 500)],
      },
    });

    expect(await new TileNearNames(tiles).near(point)).toEqual({
      road: "Marszałkowska",
      area: "Śródmieście",
    });
  });

  it("names no road farther than 100 m", async () => {
    const tiles = mapFile(15, {
      15: { roads: [road("Krucza", 150)], places: [place("Centrum", "macrohood", 300)] },
    });

    expect(await new TileNearNames(tiles).near(point)).toEqual({ road: null, area: "Centrum" });
  });

  it("names the town when no neighbourhood is within 1.5 km, and none beyond 3 km", async () => {
    const town = mapFile(15, {
      15: {
        places: [
          place("Śródmieście", "neighbourhood", 2_000),
          place("Warszawa", "locality", 2_500),
        ],
      },
    });
    const farAway = mapFile(15, { 15: { places: [place("Warszawa", "locality", 3_500)] } });

    expect(await new TileNearNames(town).near(point)).toEqual({ road: null, area: "Warszawa" });
    expect(await new TileNearNames(farAway).near(point)).toBeUndefined();
  });

  it("takes the area from the zoom 12 tile, which holds the labels around the point", async () => {
    const tiles = mapFile(15, {
      12: { places: [place("Śródmieście", "neighbourhood", 500)] },
      15: { roads: [road("Marszałkowska", 10)], places: [] },
    });

    expect(await new TileNearNames(tiles).near(point)).toEqual({
      road: "Marszałkowska",
      area: "Śródmieście",
    });
  });

  it("reads the most detailed tile the file has under the point", async () => {
    const tiles = mapFile(16, {
      12: { roads: [road("Aleje Jerozolimskie", 30)], places: [place("Warszawa", "locality", 0)] },
    });

    expect(await new TileNearNames(tiles).near(point)).toEqual({
      road: "Aleje Jerozolimskie",
      area: "Warszawa",
    });
    expect(tiles.read.slice(0, 4).map((key) => key.split("/")[0])).toEqual([
      "15",
      "14",
      "13",
      "12",
    ]);
    // Then only the zoom 12 tiles beside it that come within reach.
    expect(tiles.read.slice(4).every((key) => key.startsWith("12/"))).toBe(true);
  });

  it("names a road just across the edge of the tile under the point", async () => {
    const under = tileUnder(LATITUDE, LONGITUDE, 15);
    const east = { ...under, x: under.x + 1 };
    const edge = (east.x / 2 ** 15) * 360 - 180;
    // A north–south street about 40 m east of the edge, the point about 20 m west of it.
    const street: TestFeature = {
      properties: { kind: "minor_road", name: "Złota" },
      line: [
        [LATITUDE - 0.002, edge + 0.0006],
        [LATITUDE + 0.002, edge + 0.0006],
      ],
    };
    const stored = new Map([
      [`15/${under.x}/${under.y}`, vectorTile(under, {})],
      [`15/${east.x}/${east.y}`, vectorTile(east, { roads: [street] })],
    ]);
    const tiles: MapTiles = {
      maxZoom: async () => 15,
      tile: async (z, x, y) => {
        const bytes = stored.get(`${z}/${x}/${y}`);
        return bytes === undefined ? undefined : { bytes, compression: "none" };
      },
    };

    expect(
      await new TileNearNames(tiles).near({ latitude: LATITUDE, longitude: edge - 0.0003 }),
    ).toEqual({ road: "Złota", area: null });
  });

  it("reads gzipped tiles", async () => {
    const tiles = mapFile(15, { 15: { roads: [road("Marszałkowska", 10)] } }, "gzip");

    expect(await new TileNearNames(tiles).near(point)).toEqual({
      road: "Marszałkowska",
      area: null,
    });
  });

  it("names nothing without a tile at zoom 12 or more under the point", async () => {
    const worldOnly = mapFile(8, { 8: { roads: [road("Marszałkowska", 10)] } });
    const elsewhere = mapFile(15, {});

    expect(await new TileNearNames(worldOnly).near(point)).toBeUndefined();
    expect(await new TileNearNames(elsewhere).near(point)).toBeUndefined();
  });

  it("names nothing without a map file, or with a broken tile", async () => {
    const noFile: MapTiles = {
      maxZoom: async () => undefined,
      tile: async () => {
        throw new NoMapFile();
      },
    };
    const swappedAway: MapTiles = {
      maxZoom: async () => 15,
      tile: async () => {
        throw new NoMapFile();
      },
    };
    const broken: MapTiles = {
      maxZoom: async () => 15,
      tile: async () => ({ bytes: new Uint8Array([1, 2, 3]), compression: "gzip" }),
    };

    expect(await new TileNearNames(noFile).near(point)).toBeUndefined();
    expect(await new TileNearNames(swappedAway).near(point)).toBeUndefined();
    expect(await new TileNearNames(broken).near(point)).toBeUndefined();
  });

  it("names nothing while a hosted map is in use, without reading the file", async () => {
    const tiles = mapFile(15, { 15: { roads: [road("Marszałkowska", 10)] } });

    const names = new TileNearNames(tiles, { hostedMapInUse: () => true });

    expect(await names.near(point)).toBeUndefined();
    expect(tiles.read).toEqual([]);
  });
});
