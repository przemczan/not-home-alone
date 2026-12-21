import BetterSqlite3 from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { bestMatches } from "../../domain/address-search.ts";
import { buildAddressIndex, createAddressIndex, searchAddressIndex } from "./address-index.ts";
import type { WalkedTile } from "./pmtiles-tile-walk.ts";
import {
  tileUnder,
  vectorTile,
  type TestFeature,
  type TileAddress,
} from "./vector-tile.fixtures.ts";

// Two zoom 15 tiles side by side in Warsaw's centre, as a Protomaps v4 extract lays them out.
const WEST = tileUnder(52.2297, 21.0122, 15);
const EAST = { ...WEST, x: WEST.x + 1 };

/** The point `across` of the way over the tile from its north-west corner, each way 0–1. */
function at(tile: TileAddress, acrossX: number, acrossY: number): [number, number] {
  const tiles = 2 ** tile.z;
  const fy = (tile.y + acrossY) / tiles;
  return [
    (Math.atan(Math.sinh(Math.PI * (1 - 2 * fy))) * 180) / Math.PI,
    ((tile.x + acrossX) / tiles) * 360 - 180,
  ];
}

function road(tile: TileAddress, name: string, acrossY: number): TestFeature {
  return {
    properties: { kind: "minor_road", name },
    line: [at(tile, 0.1, acrossY), at(tile, 0.5, acrossY), at(tile, 0.9, acrossY)],
  };
}

function point(
  tile: TileAddress,
  properties: Record<string, string>,
  acrossX: number,
  acrossY: number,
): TestFeature {
  return { properties, point: at(tile, acrossX, acrossY) };
}

const tiles: WalkedTile[] = [
  {
    ...WEST,
    compression: "none",
    bytes: vectorTile(WEST, {
      places: [
        point(WEST, { kind: "locality", name: "Warszawa" }, 0.2, 0.2),
        point(WEST, { kind: "neighbourhood", name: "Śródmieście" }, 0.6, 0.6),
      ],
      roads: [
        road(WEST, "Marszałkowska", 0.5),
        { ...road(WEST, "", 0.8), properties: { kind: "rail", name: "Linia kolejowa" } },
      ],
      pois: [
        point(WEST, { kind: "school", name: "Szkoła Podstawowa nr 12" }, 0.3, 0.3),
        point(WEST, { kind: "kindergarten", name: "Przedszkole Marszałek" }, 0.4, 0.3),
      ],
      buildings: [
        // Two metres off the street, as a house's address point stands.
        point(WEST, { kind: "address", addr_housenumber: "12" }, 0.5, 0.502),
        point(WEST, { kind: "address", addr_housenumber: "120" }, 0.6, 0.502),
        point(WEST, { kind: "building", name: "Not an address" }, 0.6, 0.502),
      ],
    }),
  },
  {
    ...EAST,
    compression: "none",
    bytes: vectorTile(EAST, {
      // Marszałkowska goes on into this tile: still one street.
      roads: [road(EAST, "Marszałkowska", 0.5), road(EAST, "Nowy Świat", 0.2)],
    }),
  },
];

async function* walk(): AsyncGenerator<WalkedTile> {
  yield* tiles;
}

let db: BetterSqlite3.Database | undefined;

afterEach(() => {
  db?.close();
  db = undefined;
});

async function builtIndex(): Promise<(words: string) => unknown[]> {
  const index = new BetterSqlite3(":memory:");
  db = index;
  createAddressIndex(index);
  expect(await buildAddressIndex(index, walk)).toBe("built");
  return (words) =>
    bestMatches(searchAddressIndex(index, words), words).map(({ name, area, kind }) => ({
      name,
      area,
      kind,
    }));
}

describe("the address index of a map file", () => {
  it("finds a street once per town, with its district and town, whatever its accents", async () => {
    const search = await builtIndex();

    expect(search("marszalkowska")).toEqual([
      { name: "Marszałkowska", area: "Śródmieście, Warszawa", kind: "street" },
    ]);
    expect(search("nowy swiat")).toEqual([
      { name: "Nowy Świat", area: "Śródmieście, Warszawa", kind: "street" },
    ]);
    expect(search("linia")).toEqual([]);
    // The town typed after a street's name narrows it.
    expect(search("nowy swiat warsz")).toEqual([
      { name: "Nowy Świat", area: "Śródmieście, Warszawa", kind: "street" },
    ]);
  });

  it("finds an address point by its street's name and the start of its number", async () => {
    const search = await builtIndex();

    expect(search("Marszałkowska 12")).toEqual([
      { name: "Marszałkowska 12", area: "Śródmieście, Warszawa", kind: "address" },
      { name: "Marszałkowska 120", area: "Śródmieście, Warszawa", kind: "address" },
    ]);
  });

  it("finds towns, districts and named places by their kind", async () => {
    const search = await builtIndex();

    expect(search("srodm")).toEqual([{ name: "Śródmieście", area: "Warszawa", kind: "area" }]);
    expect(search("warszawa")).toEqual([{ name: "Warszawa", area: null, kind: "area" }]);
    expect(search("szkola 12")).toEqual([
      { name: "Szkoła Podstawowa nr 12", area: "Śródmieście, Warszawa", kind: "school" },
    ]);
    expect(search("przedszkole")).toEqual([
      { name: "Przedszkole Marszałek", area: "Śródmieście, Warszawa", kind: "nursery-school" },
    ]);
  });
});
