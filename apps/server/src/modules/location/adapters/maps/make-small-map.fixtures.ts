// Puts a small made-up map of a part of Warsaw in a server's data folder, before that server starts, for the iPhone
// app's UI tests (apps/mobile/scripts/ios-family-server.ts). A street crosses the middle of every tile each way, so
// whatever the phone shows has something of the map on it, and nothing is downloaded.
//
//   node apps/server/src/modules/location/adapters/maps/make-small-map.fixtures.ts <data folder>
import { mkdirSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { MapFileStore } from "./map-file-store.ts";
import { installMapFile } from "./map-file.fixtures.ts";
import { tileUnder, vectorTile, type TileAddress } from "./vector-tile.fixtures.ts";
import { buildArchive, type ArchiveTile } from "../pmtiles/pmtiles.fixtures.ts";

/** Around the family's places, with room for a phone's screen. */
const AREA = { north: 52.29, west: 20.9, south: 52.17, east: 21.12 };
const MIN_ZOOM = 9;
const MAX_ZOOM = 14;

/** Puts the map where a finished download would. */
async function installSmallMap(dataDirectory: string): Promise<void> {
  const folder = path.join(dataDirectory, "maps");
  mkdirSync(folder, { recursive: true });
  await installMapFile(new MapFileStore(folder), buildArchive(tilesOf(AREA)).bytes);
}

function tilesOf(area: typeof AREA): ArchiveTile[] {
  const tiles: ArchiveTile[] = [];
  for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) {
    const first = tileUnder(area.north, area.west, z);
    const last = tileUnder(area.south, area.east, z);
    for (let x = first.x; x <= last.x; x++) {
      for (let y = first.y; y <= last.y; y++) {
        tiles.push({ z, x, y, bytes: gzipSync(streetsOf({ z, x, y })) });
      }
    }
  }
  return tiles;
}

function street(name: string): Readonly<Record<string, string>> {
  return { kind: "major_road", name };
}

function streetsOf({ z, x, y }: TileAddress): Uint8Array {
  const middle = [latitudeOf(y + 0.5, z), longitudeOf(x + 0.5, z)] as const;
  return vectorTile(
    { z, x, y },
    {
      roads: [
        {
          properties: street("Long Street"),
          line: [
            [middle[0], longitudeOf(x, z)],
            [middle[0], longitudeOf(x + 1, z)],
          ],
        },
        {
          properties: street("Cross Street"),
          line: [
            [latitudeOf(y, z), middle[1]],
            [latitudeOf(y + 1, z), middle[1]],
          ],
        },
      ],
    },
  );
}

/** Web Mercator the other way round: where a tile's edge is, `x` and `y` in tiles of zoom `z`. */
function longitudeOf(x: number, z: number): number {
  return (x / 2 ** z) * 360 - 180;
}

function latitudeOf(y: number, z: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
}

const [dataDirectory] = process.argv.slice(2);
if (dataDirectory === undefined)
  throw new Error("Usage: node make-small-map.fixtures.ts <data folder>");
await installSmallMap(path.resolve(dataDirectory));
