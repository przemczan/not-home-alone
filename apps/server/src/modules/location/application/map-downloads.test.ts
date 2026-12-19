import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import {
  InvalidMapArea,
  MapCheckFailed,
  MapDownloadRunning,
  MapSourceChanged,
  NotEnoughSpace,
} from "../domain/errors.ts";
import type { MapArea } from "../domain/map-area.ts";
import { FakeMapSources } from "../index.fixtures.ts";
import type { InstalledMapFile } from "../ports/map-file.ts";
import { MapDownloads, type MapDownloadLog } from "./map-downloads.ts";

const POLAND: MapArea = { region: { kind: "country", code: "PL", detail: "zoom-12" }, world: true };
const WARSAW: MapArea = {
  region: { kind: "box", west: 20.85, south: 52.09, east: 21.27, north: 52.37, detail: "full" },
  world: false,
};
const MB = 1_000_000;

interface Harness {
  readonly downloads: MapDownloads;
  readonly sources: FakeMapSources;
  readonly clock: FakeClock;
  readonly installed: (InstalledMapFile & { fileName: string })[];
  readonly reloads: number[];
  readonly checks: number[];
  readonly errors: unknown[];
  readonly lock: { held: boolean };
  free: number;
}

function harness(): Harness {
  const sources = new FakeMapSources();
  sources.planBytes = 400 * MB;
  const clock = new FakeClock("2026-12-19T10:00:00.000Z");
  const lock = { held: false };
  const log: MapDownloadLog = {
    info: () => undefined,
    error: (details) => {
      h.errors.push("err" in details ? details.err : details);
    },
  };
  let paths = 0;
  const h: Harness = {
    sources,
    clock,
    installed: [],
    reloads: [],
    checks: [],
    errors: [],
    lock,
    free: 2_000 * MB,
    downloads: new MapDownloads({
      catalog: sources.catalog,
      extractor: sources.extractor,
      // The fake extractor writes the archive itself: a path in memory is enough here.
      files: {
        current: () => h.installed.at(-1),
        newFilePath: () => `/maps/map-${String((paths += 1))}.pmtiles`,
        install: async (file) => {
          h.installed.push(file);
        },
      },
      reload: { reload: () => h.reloads.push(h.installed.length) },
      diskSpace: {
        freeBytes: async () => h.free,
        reserveBytes: () => 100 * MB,
        checkFreeSpace: async () => {
          h.checks.push(h.installed.length);
        },
      },
      lock: {
        take: () => {
          if (lock.held) return undefined;
          lock.held = true;
          return {
            release: () => {
              lock.held = false;
            },
          };
        },
      },
      clock,
      log,
    }),
  };
  // The paths are in memory: the fake extractor writes no file.
  sources.writesFiles = false;
  return h;
}

describe("measuring a map area", () => {
  it("answers the size from the newest build, the free space and the reserve", async () => {
    const h = harness();

    await expect(h.downloads.measure(POLAND)).resolves.toEqual({
      bytes: 400 * MB,
      freeBytes: 2_000 * MB,
      reserveBytes: 100 * MB,
      buildDate: "2026-12-01",
    });
    expect(h.sources.plans).toHaveLength(1);
    expect(h.sources.plans[0]?.at(-1)).toMatchObject({ maxZoom: 8 });
  });

  it("plans an area again only after 30 minutes or from a newer build", async () => {
    const h = harness();

    await h.downloads.measure(POLAND);
    await h.downloads.measure(POLAND);
    expect(h.sources.plans).toHaveLength(1);
    h.clock.advance({ minutes: 31 });
    await h.downloads.measure(POLAND);
    expect(h.sources.plans).toHaveLength(2);
    h.sources.build = {
      url: "https://build.protomaps.com/20261218.pmtiles",
      buildDate: "2026-12-18",
    };
    await expect(h.downloads.measure(POLAND)).resolves.toMatchObject({ buildDate: "2026-12-18" });
    expect(h.sources.plans).toHaveLength(3);
  });

  it("refuses a country it has no boxes for", async () => {
    const h = harness();

    await expect(
      h.downloads.measure({
        region: { kind: "country", code: "XX", detail: "full" },
        world: false,
      }),
    ).rejects.toThrow(InvalidMapArea);
  });
});

describe("downloading a map file", () => {
  it("writes the measured plan, installs it, reloads the tiles and checks the free space", async () => {
    const h = harness();
    await h.downloads.measure(WARSAW);
    const release = h.sources.hold();

    await h.downloads.start(WARSAW);

    expect(h.downloads.state()).toEqual({
      state: "running",
      area: WARSAW,
      bytesDone: 200 * MB,
      bytesTotal: 400 * MB,
      startedAt: new Date("2026-12-19T10:00:00.000Z"),
    });
    expect(h.sources.plans).toHaveLength(1);
    h.clock.advance({ minutes: 5 });
    release();
    await h.downloads.idle();

    expect(h.installed).toEqual([
      {
        area: WARSAW,
        buildDate: "2026-12-01",
        sourceUrl: "https://build.protomaps.com/20261201.pmtiles",
        bytes: 400 * MB,
        downloadedAt: "2026-12-19T10:05:00.000Z",
        fileName: "map-1.pmtiles",
      },
    ]);
    expect(h.reloads).toEqual([1]);
    expect(h.checks).toEqual([1]);
    expect(h.downloads.state()).toBeNull();
    expect(h.lock.held).toBe(false);
  });

  it("refuses a second download while one runs, and one while the lock is another's", async () => {
    const h = harness();
    const release = h.sources.hold();
    await h.downloads.start(WARSAW);

    await expect(h.downloads.start(POLAND)).rejects.toThrow(MapDownloadRunning);
    release();
    await h.downloads.idle();

    h.lock.held = true;
    await expect(h.downloads.start(POLAND)).rejects.toThrow(MapDownloadRunning);
    await expect(h.downloads.download(POLAND, () => undefined)).rejects.toThrow(MapDownloadRunning);
  });

  it("refuses an area that would leave less free space than the reserve, freeing the lock", async () => {
    const h = harness();
    h.free = 499 * MB;

    await expect(h.downloads.start(WARSAW)).rejects.toThrow(NotEnoughSpace);
    expect(h.lock.held).toBe(false);
    expect(h.downloads.state()).toBeNull();
    h.free = 500 * MB;
    await expect(h.downloads.start(WARSAW)).resolves.toBeUndefined();
    await h.downloads.idle();
  });

  it.each([
    [new MapSourceChanged(), "source-changed"],
    [new MapCheckFailed("The tile at 12/2287/1342 differs."), "check-failed"],
    [Object.assign(new Error("no space left on device"), { code: "ENOSPC" }), "not-enough-space"],
    [new Error("EACCES"), "check-failed"],
  ] as const)(
    "shows a write failing with %s as %s, installing nothing",
    async (failure, reason) => {
      const h = harness();
      h.sources.writeFailure = failure;

      await h.downloads.start(WARSAW);
      await h.downloads.idle();

      expect(h.downloads.state()).toEqual({
        state: "failed",
        area: WARSAW,
        reason,
        failedAt: new Date("2026-12-19T10:00:00.000Z"),
      });
      expect(h.installed).toEqual([]);
      expect(h.reloads).toEqual([]);
      expect(h.errors).toEqual([failure]);
      expect(h.lock.held).toBe(false);
    },
  );

  it("downloads in the caller's time for the admin command, reporting each step", async () => {
    const h = harness();
    const steps: [number, number][] = [];

    const installed = await h.downloads.download(POLAND, (done, total) =>
      steps.push([done, total]),
    );

    expect(installed).toMatchObject({ area: POLAND, bytes: 400 * MB });
    expect(steps).toEqual([
      [200 * MB, 400 * MB],
      [400 * MB, 400 * MB],
    ]);
    expect(h.lock.held).toBe(false);
  });

  it("throws the write's failure to the admin command", async () => {
    const h = harness();
    h.sources.writeFailure = new MapSourceChanged();

    await expect(h.downloads.download(POLAND, () => undefined)).rejects.toThrow(MapSourceChanged);
    expect(h.downloads.state()).toMatchObject({ state: "failed", reason: "source-changed" });
    expect(h.lock.held).toBe(false);
  });

  it("plans afresh after a failed download, so a changed build is read again", async () => {
    const h = harness();
    await h.downloads.measure(WARSAW);
    h.sources.writeFailure = new MapSourceChanged();
    await h.downloads.start(WARSAW);
    await h.downloads.idle();
    h.sources.writeFailure = undefined;

    await h.downloads.start(WARSAW);
    await h.downloads.idle();

    expect(h.sources.plans).toHaveLength(2);
    expect(h.installed).toHaveLength(1);
  });

  it("keeps the download installed when the free space check after it fails", async () => {
    const h = harness();
    const failure = new Error("database is locked");
    const downloads = new MapDownloads({
      catalog: h.sources.catalog,
      extractor: h.sources.extractor,
      files: {
        current: () => undefined,
        newFilePath: () => "/maps/a.pmtiles",
        install: async () => undefined,
      },
      diskSpace: {
        freeBytes: async () => h.free,
        reserveBytes: () => 0,
        checkFreeSpace: () => Promise.reject(failure),
      },
      lock: { take: () => ({ release: () => undefined }) },
      clock: h.clock,
      log: {
        info: () => undefined,
        error: (details) => h.errors.push("err" in details ? details.err : details),
      },
    });

    await expect(downloads.download(WARSAW, () => undefined)).resolves.toMatchObject({
      area: WARSAW,
    });
    expect(downloads.state()).toBeNull();
    expect(h.errors).toEqual([failure]);
  });
});
