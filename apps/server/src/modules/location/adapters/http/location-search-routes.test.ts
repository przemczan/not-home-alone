import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { problemTypes, type AddressSearch } from "@nothomealone/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installMapFile } from "../maps/map-file.fixtures.ts";
import { MapFileStore } from "../maps/map-file-store.ts";
import { tileUnder, vectorTile } from "../maps/vector-tile.fixtures.ts";
import { buildArchive } from "../pmtiles/pmtiles.fixtures.ts";
import {
  answered,
  call,
  closeLocationFamilies,
  expectProblem,
  locationFamily,
} from "./location-routes.fixtures.ts";

afterEach(async () => {
  await closeLocationFamilies();
});

const search = (q: string) => ({
  method: "GET" as const,
  url: `/api/v1/location/search?q=${encodeURIComponent(q)}&lang=pl`,
});

describe("GET /api/v1/location/search", () => {
  it("searches nowhere without a map file, then the names of the one installed", async () => {
    const family = await locationFamily();
    const ola = await family.makeSignedInMember({ role: "child" });

    expect(await answered<AddressSearch>(call(family, ola, search("Puławska")))).toEqual({
      source: null,
      results: [],
    });
    expectProblem(await call(family, ola, search("Pu")), 400, problemTypes.validationFailed);

    // One zoom 15 tile, gzipped as the builds store them, with one street on it.
    const at = tileUnder(52.2297, 21.0122, 15);
    const tile = vectorTile(at, {
      roads: [
        {
          properties: { kind: "major_road", name: "Puławska" },
          line: [
            [52.2297, 21.0122],
            [52.2295, 21.0124],
          ],
        },
      ],
    });
    await installMapFile(
      new MapFileStore(join(family.dataDir, "maps")),
      buildArchive([{ ...at, bytes: gzipSync(tile) }]).bytes,
    );

    // The first search finds the file and starts its index; the index answers once built.
    await vi.waitFor(async () => {
      expect(await answered<AddressSearch>(call(family, ola, search("pulawska")))).toEqual({
        source: "map-file",
        results: [
          {
            name: "Puławska",
            area: null,
            kind: "street",
            latitude: expect.any(Number),
            longitude: expect.any(Number),
          },
        ],
      });
    });
  });
});
