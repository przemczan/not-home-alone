import { join } from "node:path";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
import {
  LOCATION_MODULE_KEY,
  problemTypes,
  type HostedMap,
  type LocationMap,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import type { SignedInTestMember } from "../../../../../test/support/members.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { MAP_FILE_ATTRIBUTION } from "../../domain/hosted-maps.ts";
import { installMapFile } from "../maps/map-file.fixtures.ts";
import { MapFileStore } from "../maps/map-file-store.ts";
import { buildArchive } from "../pmtiles/pmtiles.fixtures.ts";
import { locationSettings } from "../sqlite/schema.ts";
import {
  answered,
  call,
  closeLocationFamilies,
  expectProblem,
  expectStatus,
  locationFamily,
  type LocationFamily,
} from "./location-routes.fixtures.ts";

const gzipAsync = promisify(gzip);

afterEach(async () => {
  await closeLocationFamilies();
});

interface MapFamily extends LocationFamily {
  readonly parent: SignedInTestMember;
  readonly child: SignedInTestMember;
  readonly store: MapFileStore;
}

async function mapFamily(): Promise<MapFamily> {
  const family = await locationFamily();
  const parent = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  const child = await family.makeSignedInMember({ role: "child" });
  return { ...family, parent, child, store: new MapFileStore(join(family.dataDir, "maps")) };
}

/** A map file of zooms 10–12 with one tile at each, gzipped as the builds store them. */
async function installRoads(family: MapFamily): Promise<Buffer> {
  const roads = await gzipAsync("roads of Warsaw");
  await installMapFile(
    family.store,
    buildArchive([
      { z: 10, x: 571, y: 335, bytes: roads },
      { z: 12, x: 2287, y: 1342, bytes: roads },
    ]).bytes,
  );
  return roads;
}

async function setPermission(
  family: MapFamily,
  member: SignedInTestMember,
  permission: "none" | "view" | "edit",
): Promise<void> {
  await expectStatus(
    call(family, family.parent, {
      method: "PUT",
      url: `/api/v1/members/${member.member.id}/permissions`,
      payload: { permissions: { [LOCATION_MODULE_KEY]: permission } },
    }),
    200,
  );
}

function setHostedMap(family: MapFamily, hosted: HostedMap): void {
  family.database.db
    .insert(locationSettings)
    .values({
      familyId: family.familyId,
      hostedMapProvider: hosted.provider,
      hostedMapApiKey: hosted.apiKey,
      googleMapsInPlayApp: hosted.googleMapsInPlayApp,
    })
    .onConflictDoUpdate({
      target: locationSettings.familyId,
      set: {
        hostedMapProvider: hosted.provider,
        hostedMapApiKey: hosted.apiKey,
        googleMapsInPlayApp: hosted.googleMapsInPlayApp,
      },
    })
    .run();
}

describe("GET /api/v1/location/tiles/:z/:x/:y", () => {
  it("gives the tile as stored, gzip-encoded, with private caching", async () => {
    const family = await mapFamily();
    const roads = await installRoads(family);

    const response = await call(family, family.child, {
      method: "GET",
      url: "/api/v1/location/tiles/12/2287/1342",
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["content-type"]).toBe("application/vnd.mapbox-vector-tile");
    expect(response.headers["content-encoding"]).toBe("gzip");
    expect(response.headers["cache-control"]).toBe("private, max-age=86400");
    expect(response.headers["content-length"]).toBe(String(roads.length));
    expect(response.rawPayload).toEqual(roads);
  });

  it("answers 204 where the file has no tile", async () => {
    const family = await mapFamily();
    await installRoads(family);

    for (const url of [
      "/api/v1/location/tiles/12/2287/1343",
      "/api/v1/location/tiles/14/0/0",
      "/api/v1/location/tiles/3/9/0",
    ]) {
      const response = await call(family, family.child, { method: "GET", url });
      expect(response.statusCode, url).toBe(204);
      expect(response.headers["cache-control"], url).toBe("private, max-age=86400");
      expect(response.body).toBe("");
    }
  });

  it("answers no-map-file until there is one", async () => {
    const family = await mapFamily();
    expectProblem(
      await call(family, family.child, { method: "GET", url: "/api/v1/location/tiles/0/0/0" }),
      404,
      problemTypes.noMapFile,
    );
  });

  it("needs a sign-in, and view on location", async () => {
    const family = await mapFamily();
    await installRoads(family);
    const url = "/api/v1/location/tiles/12/2287/1342";

    expectProblem(
      await family.app.inject({ method: "GET", url, headers: apiHeaders }),
      401,
      problemTypes.signInRequired,
    );
    await setPermission(family, family.child, "view");
    await expectStatus(call(family, family.child, { method: "GET", url }), 200);
    await setPermission(family, family.child, "none");
    const refused = await call(family, family.child, { method: "GET", url });
    expect(refused.statusCode).toBe(403);
  });

  it("refuses a zoom past 30 or a negative column", async () => {
    const family = await mapFamily();
    for (const url of ["/api/v1/location/tiles/31/0/0", "/api/v1/location/tiles/1/-1/0"]) {
      expectProblem(
        await call(family, family.child, { method: "GET", url }),
        400,
        problemTypes.validationFailed,
      );
    }
  });
});

describe("GET /api/v1/location/map", () => {
  it("tells the map isn't set up while there is no map file", async () => {
    const family = await mapFamily();

    expect(
      await answered<LocationMap>(
        call(family, family.child, { method: "GET", url: "/api/v1/location/map" }),
      ),
    ).toEqual({
      source: "map-file",
      ready: false,
      attribution: MAP_FILE_ATTRIBUTION,
      style: null,
      googleMapsInPlayApp: false,
    });
  });

  it("gives the map file's style, its tiles, fonts and sprites on this server", async () => {
    const family = await mapFamily();
    await installRoads(family);

    const map = await answered<LocationMap>(
      call(family, family.child, {
        method: "GET",
        url: "/api/v1/location/map?flavor=dark&lang=pl",
      }),
    );

    expect(map).toMatchObject({ source: "map-file", ready: true, googleMapsInPlayApp: false });
    const style = map.style !== null && "document" in map.style ? map.style.document : {};
    const origin = "http://localhost:8470";
    expect(style).toMatchObject({
      version: 8,
      glyphs: `${origin}/map-assets/fonts/{fontstack}/{range}.pbf`,
      sprite: `${origin}/map-assets/sprites/v4/dark`,
      sources: {
        protomaps: {
          type: "vector",
          tiles: [`${origin}/api/v1/location/tiles/{z}/{x}/{y}`],
          minzoom: 10,
          maxzoom: 12,
          attribution: MAP_FILE_ATTRIBUTION,
        },
      },
    });
    const layers = style["layers"];
    expect(Array.isArray(layers) ? layers.length : 0).toBeGreaterThan(10);
    const sources = new Set(JSON.stringify(layers).match(/"source":"[^"]*"/g));
    expect(sources).toEqual(new Set(['"source":"protomaps"']));
    expect(JSON.stringify(layers)).toContain("name:pl");
  });

  it("gives a hosted provider's style, the family's key in it, and the Play app's choice", async () => {
    const family = await mapFamily();
    await installRoads(family);
    setHostedMap(family, { provider: "maptiler", apiKey: "family-key", googleMapsInPlayApp: true });

    expect(
      await answered<LocationMap>(
        call(family, family.child, { method: "GET", url: "/api/v1/location/map?flavor=dark" }),
      ),
    ).toMatchObject({
      source: "maptiler",
      ready: true,
      style: { url: "https://api.maptiler.com/maps/streets-v2-dark/style.json?key=family-key" },
      googleMapsInPlayApp: true,
    });

    setHostedMap(family, { provider: "openfreemap", apiKey: null, googleMapsInPlayApp: false });
    const map = await answered<LocationMap>(
      call(family, family.child, { method: "GET", url: "/api/v1/location/map" }),
    );
    expect(map.style).toEqual({ url: "https://tiles.openfreemap.org/styles/liberty" });
    expect(map.attribution).toContain("OpenFreeMap");
  });

  it("needs a sign-in, and view on location", async () => {
    const family = await mapFamily();
    const url = "/api/v1/location/map";
    expectProblem(
      await family.app.inject({ method: "GET", url, headers: apiHeaders }),
      401,
      problemTypes.signInRequired,
    );
    await setPermission(family, family.child, "none");
    expect((await call(family, family.child, { method: "GET", url })).statusCode).toBe(403);
  });
});
