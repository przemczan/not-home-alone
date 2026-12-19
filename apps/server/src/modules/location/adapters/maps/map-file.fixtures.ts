import { writeFile } from "node:fs/promises";
import { basename } from "node:path";
import type { MapFile } from "@nothomealone/contracts";
import type { MapFileRecord, MapFileStore } from "./map-file-store.ts";

// Helpers the map file's tests share: a PMTiles archive put in a store as a download would.

/** A map file's record as a finished download of a box around Warsaw would write it. */
export const WARSAW_MAP_FILE: MapFile = {
  area: {
    region: { kind: "box", west: 20.8, south: 52.1, east: 21.3, north: 52.4, detail: "full" },
    world: false,
  },
  buildDate: "2026-12-18",
  sourceUrl: "https://build.protomaps.com/20261218.pmtiles",
  bytes: 0,
  downloadedAt: "2026-12-19T10:00:00.000Z",
};

/** Writes the archive at a new path of the store and installs it; answers its record. */
export async function installMapFile(
  store: MapFileStore,
  archive: Uint8Array,
  mapFile: MapFile = WARSAW_MAP_FILE,
): Promise<MapFileRecord> {
  const path = store.newFilePath();
  await writeFile(path, archive);
  const record = { ...mapFile, bytes: archive.byteLength, fileName: basename(path) };
  await store.install(record);
  return record;
}
