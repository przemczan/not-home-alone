import { gzip } from "node:zlib";
import { promisify } from "node:util";
import {
  LOCATION_MODULE_KEY,
  mapChangedEvent,
  problemTypes,
  type LocationSettings,
  type MapArea,
  type MapSize,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SignedInTestMember } from "../../../../../test/support/members.ts";
import {
  ModuleDataDeletion,
  ModuleRegistry,
  type ModuleDiskSpace,
} from "../../../../platform/modules/index.ts";
import { silentLogger } from "../../../../test-support/test-app.ts";
import { FakeMapSources } from "../../index.fixtures.ts";
import { MapSourceChanged } from "../../domain/errors.ts";
import { buildArchive } from "../pmtiles/pmtiles.fixtures.ts";
import {
  answered,
  call,
  closeLocationFamilies,
  expectProblem,
  expectStatus,
  locationFamily,
  type LocationFamily,
  type LocationFamilyOptions,
} from "./location-routes.fixtures.ts";

const gzipAsync = promisify(gzip);

afterEach(async () => {
  await closeLocationFamilies();
});

const MB = 1_000_000;

const WARSAW: MapArea = {
  region: { kind: "box", west: 20.85, south: 52.09, east: 21.27, north: 52.37, detail: "full" },
  world: false,
};

interface SettingsFamily extends LocationFamily {
  readonly admin: SignedInTestMember;
  readonly parent: SignedInTestMember;
  readonly child: SignedInTestMember;
  readonly sources: FakeMapSources;
}

async function settingsFamily(options: LocationFamilyOptions = {}): Promise<SettingsFamily> {
  const sources = options.mapSources ?? new FakeMapSources();
  const family = await locationFamily({ ...options, mapSources: sources });
  return {
    ...family,
    admin: await family.makeSignedInMember({ role: "parent", isAdmin: true }),
    parent: await family.makeSignedInMember({ role: "parent" }),
    child: await family.makeSignedInMember({ role: "child" }),
    sources,
  };
}

function diskSpace(freeBytes: number): ModuleDiskSpace & { readonly checks: number[] } {
  const checks: number[] = [];
  return {
    checks,
    freeBytes: async () => freeBytes,
    reserveBytes: () => 100 * MB,
    checkFreeSpace: async () => {
      checks.push(Date.now());
    },
  };
}

async function settingsOf(family: SettingsFamily): Promise<LocationSettings> {
  return answered<LocationSettings>(
    call(family, family.admin, { method: "GET", url: "/api/v1/location/settings" }),
  );
}

/** How often the module told everyone with view that the map changed. */
function mapChanges(family: SettingsFamily): number {
  return family.published.filter(
    ({ event, options }) =>
      event.type === mapChangedEvent.type && options.audience.kind === "module",
  ).length;
}

/** Waits until the download running in the background has ended, well or not. */
async function downloadEnded(family: SettingsFamily): Promise<LocationSettings> {
  return vi.waitFor(async () => {
    const settings = await settingsOf(family);
    expect(settings.download?.state).not.toBe("running");
    return settings;
  });
}

describe("GET and PUT /api/v1/location/settings", () => {
  it("gives the defaults before an admin sets anything", async () => {
    const family = await settingsFamily();

    expect(await settingsOf(family)).toEqual({
      historyDays: 7,
      mapFile: null,
      hostedMap: { provider: null, apiKey: null, googleMapsInPlayApp: false },
      download: null,
    });
  });

  it("changes the history kept and the hosted map, and gives them back", async () => {
    const family = await settingsFamily();
    const change = {
      historyDays: 30,
      hostedMap: { provider: "maptiler", apiKey: "family-key", googleMapsInPlayApp: true },
    };

    const changed = await answered<LocationSettings>(
      call(family, family.admin, {
        method: "PUT",
        url: "/api/v1/location/settings",
        payload: change,
      }),
    );

    expect(changed).toEqual({ ...change, mapFile: null, download: null });
    expect(await settingsOf(family)).toEqual(changed);
    expect(
      await answered<{ source: string }>(
        call(family, family.child, { method: "GET", url: "/api/v1/location/map" }),
      ),
    ).toMatchObject({ source: "maptiler", googleMapsInPlayApp: true });
  });

  it("tells everyone with view when the hosted map changes, not when only the history does", async () => {
    const family = await settingsFamily();
    const put = (historyDays: number, provider: string | null) =>
      answered(
        call(family, family.admin, {
          method: "PUT",
          url: "/api/v1/location/settings",
          payload: {
            historyDays,
            hostedMap: { provider, apiKey: null, googleMapsInPlayApp: false },
          },
        }),
      );

    await put(30, null);
    expect(mapChanges(family)).toBe(0);

    await put(30, "openfreemap");
    expect(mapChanges(family)).toBe(1);
  });

  it.each([
    ["MapTiler without a key", { provider: "maptiler", apiKey: null, googleMapsInPlayApp: false }],
    [
      "OpenFreeMap with a key",
      { provider: "openfreemap", apiKey: "k", googleMapsInPlayApp: false },
    ],
    ["an unknown provider", { provider: "google", apiKey: null, googleMapsInPlayApp: false }],
  ])("refuses %s", async (_name, hostedMap) => {
    const family = await settingsFamily();

    expectProblem(
      await call(family, family.admin, {
        method: "PUT",
        url: "/api/v1/location/settings",
        payload: { historyDays: 7, hostedMap },
      }),
      400,
      problemTypes.validationFailed,
    );
  });

  it("refuses a history length that isn't one of the choices", async () => {
    const family = await settingsFamily();

    expectProblem(
      await call(family, family.admin, {
        method: "PUT",
        url: "/api/v1/location/settings",
        payload: {
          historyDays: 3,
          hostedMap: { provider: null, apiKey: null, googleMapsInPlayApp: false },
        },
      }),
      400,
      problemTypes.validationFailed,
    );
  });

  it("is an admin's only: a Parent who isn't one and a Child are forbidden", async () => {
    const family = await settingsFamily();
    const body = {
      historyDays: 1,
      hostedMap: { provider: null, apiKey: null, googleMapsInPlayApp: false },
    };

    for (const member of [family.parent, family.child]) {
      for (const request of [
        { method: "GET", url: "/api/v1/location/settings" },
        { method: "PUT", url: "/api/v1/location/settings", payload: body },
        { method: "POST", url: "/api/v1/location/map/size", payload: { area: WARSAW } },
        { method: "POST", url: "/api/v1/location/map/download", payload: { area: WARSAW } },
      ] as const) {
        expectProblem(await call(family, member, request), 403, problemTypes.forbidden);
      }
    }
    expect((await settingsOf(family)).historyDays).toBe(7);
    expect(family.sources.plans).toEqual([]);
  });
});

async function policyOf(family: SettingsFamily): Promise<string> {
  const response = await family.app.inject({ method: "GET", url: "/api/v1/health" });
  return String(response.headers["content-security-policy"]);
}

function directive(policy: string, name: string): string | undefined {
  return policy
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `));
}

describe("the hosted map in the web's Content Security Policy", () => {
  it("stays the instance's own without a hosted map", async () => {
    const family = await settingsFamily();
    const policy = await policyOf(family);

    expect(directive(policy, "connect-src")).toBe("connect-src 'self'");
    expect(directive(policy, "img-src")).toBe("img-src 'self' data:");
  });

  it("adds the provider's origins to connect-src and img-src from the next answer, while location is on", async () => {
    const family = await settingsFamily();
    await expectStatus(
      call(family, family.admin, {
        method: "PUT",
        url: "/api/v1/location/settings",
        payload: {
          historyDays: 7,
          hostedMap: { provider: "openfreemap", apiKey: null, googleMapsInPlayApp: false },
        },
      }),
      200,
    );

    const policy = await policyOf(family);
    expect(directive(policy, "connect-src")).toBe(
      "connect-src 'self' https://tiles.openfreemap.org",
    );
    expect(directive(policy, "img-src")).toBe("img-src 'self' data: https://tiles.openfreemap.org");
    expect(directive(policy, "worker-src")).toBe("worker-src 'self'");
    expect(directive(policy, "script-src")).toBe("script-src 'self'");

    await expectStatus(
      call(family, family.admin, {
        method: "PUT",
        url: `/api/v1/modules/${LOCATION_MODULE_KEY}/switch`,
        payload: { on: false },
      }),
      200,
    );
    expect(directive(await policyOf(family), "connect-src")).toBe("connect-src 'self'");
  });

  it("drops the provider's origins once Location's data is deleted", async () => {
    const family = await settingsFamily();
    const switchLocation = async (on: boolean): Promise<void> => {
      await expectStatus(
        call(family, family.admin, {
          method: "PUT",
          url: `/api/v1/modules/${LOCATION_MODULE_KEY}/switch`,
          payload: { on },
        }),
        200,
      );
    };
    await expectStatus(
      call(family, family.admin, {
        method: "PUT",
        url: "/api/v1/location/settings",
        payload: {
          historyDays: 7,
          hostedMap: { provider: "openfreemap", apiKey: null, googleMapsInPlayApp: false },
        },
      }),
      200,
    );
    expect(directive(await policyOf(family), "connect-src")).toContain("tiles.openfreemap.org");
    await switchLocation(false);

    await new ModuleDataDeletion({
      registry: new ModuleRegistry([family.definition]),
      database: family.database,
      familyId: family.familyId,
      files: family.files,
      notifications: { deleteForModule: () => undefined },
      madeThrough: { deleteForModule: () => undefined },
      logger: silentLogger,
    }).delete(LOCATION_MODULE_KEY);
    await switchLocation(true);

    expect(directive(await policyOf(family), "connect-src")).toBe("connect-src 'self'");
  });
});

describe("POST /api/v1/location/map/size", () => {
  it("measures the area from the newest build, with the free space and the reserve", async () => {
    const family = await settingsFamily({ diskSpace: diskSpace(5_000 * MB) });
    family.sources.planBytes = 120 * MB;

    const size = await answered<MapSize>(
      call(family, family.admin, {
        method: "POST",
        url: "/api/v1/location/map/size",
        payload: { area: WARSAW },
      }),
    );

    expect(size).toEqual({
      bytes: 120 * MB,
      freeBytes: 5_000 * MB,
      reserveBytes: 100 * MB,
      buildDate: "2026-12-01",
    });
    expect(family.sources.plans).toEqual([
      [{ west: 20.85, south: 52.09, east: 21.27, north: 52.37, minZoom: 0, maxZoom: 15 }],
    ]);
  });

  it("answers map-source-unavailable when the builds can't be reached", async () => {
    const family = await settingsFamily();
    family.sources.unavailable();

    expectProblem(
      await call(family, family.admin, {
        method: "POST",
        url: "/api/v1/location/map/size",
        payload: { area: WARSAW },
      }),
      502,
      problemTypes.mapSourceUnavailable,
    );
  });

  it("refuses a country it has no boxes for, and an area of nothing", async () => {
    const family = await settingsFamily();

    for (const area of [
      { region: { kind: "country", code: "XX", detail: "full" }, world: false },
      { region: null, world: false },
    ]) {
      expectProblem(
        await call(family, family.admin, {
          method: "POST",
          url: "/api/v1/location/map/size",
          payload: { area },
        }),
        400,
        problemTypes.validationFailed,
      );
    }
  });
});

describe("POST /api/v1/location/map/download", () => {
  it("starts the download, shows its progress, then serves the new map file's tiles", async () => {
    const space = diskSpace(5_000 * MB);
    const family = await settingsFamily({ diskSpace: space });
    const roads = await gzipAsync("roads of Warsaw");
    family.sources.archive = buildArchive([{ z: 12, x: 2287, y: 1342, bytes: roads }]).bytes;
    const release = family.sources.hold();

    await expectStatus(
      call(family, family.admin, {
        method: "POST",
        url: "/api/v1/location/map/download",
        payload: { area: WARSAW },
      }),
      202,
    );

    const total = family.sources.archive.byteLength;
    expect((await settingsOf(family)).download).toEqual({
      state: "running",
      area: WARSAW,
      bytesDone: Math.floor(total / 2),
      bytesTotal: total,
      startedAt: expect.any(String),
    });
    expectProblem(
      await call(family, family.child, {
        method: "GET",
        url: "/api/v1/location/tiles/12/2287/1342",
      }),
      404,
      problemTypes.noMapFile,
    );
    expect(mapChanges(family)).toBe(0);
    release();

    const settings = await downloadEnded(family);
    expect(mapChanges(family)).toBe(1);
    expect(settings.download).toBeNull();
    expect(settings.mapFile).toEqual({
      area: WARSAW,
      buildDate: "2026-12-01",
      sourceUrl: "https://build.protomaps.com/20261201.pmtiles",
      bytes: total,
      downloadedAt: expect.any(String),
    });
    const tile = await call(family, family.child, {
      method: "GET",
      url: "/api/v1/location/tiles/12/2287/1342",
    });
    expect(tile.statusCode, tile.body).toBe(200);
    expect(tile.rawPayload).toEqual(roads);
    expect(space.checks).toHaveLength(1);
  });

  it("refuses an area that would leave less free space than the upload reserve", async () => {
    const family = await settingsFamily({ diskSpace: diskSpace(150 * MB) });
    family.sources.planBytes = 60 * MB;

    expectProblem(
      await call(family, family.admin, {
        method: "POST",
        url: "/api/v1/location/map/download",
        payload: { area: WARSAW },
      }),
      409,
      problemTypes.notEnoughSpace,
    );
    expect((await settingsOf(family)).download).toBeNull();
  });

  it("refuses a second download while one runs", async () => {
    const family = await settingsFamily();
    const release = family.sources.hold();
    const download = {
      method: "POST",
      url: "/api/v1/location/map/download",
      payload: { area: WARSAW },
    } as const;
    await expectStatus(call(family, family.admin, download), 202);

    expectProblem(await call(family, family.admin, download), 409, problemTypes.mapDownloadRunning);
    release();
    await downloadEnded(family);
  });

  it("shows why a download failed, keeping no map file", async () => {
    const family = await settingsFamily();
    family.sources.writeFailure = new MapSourceChanged();

    await expectStatus(
      call(family, family.admin, {
        method: "POST",
        url: "/api/v1/location/map/download",
        payload: { area: WARSAW },
      }),
      202,
    );

    const settings = await downloadEnded(family);
    expect(settings.download).toEqual({
      state: "failed",
      area: WARSAW,
      reason: "source-changed",
      failedAt: expect.any(String),
    });
    expect(settings.mapFile).toBeNull();
  });
});
