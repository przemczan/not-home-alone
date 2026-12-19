import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { MapSourceUnavailable } from "../../domain/errors.ts";
import { BUILDS_URL, HttpMapBuildCatalog, TILESET_SCHEMA_MAJOR } from "./http-map-build-catalog.ts";
import { buildFixture, fakeArchiveServer, FIXTURE_METADATA } from "./pmtiles.fixtures.ts";

const USER_AGENT = "NotHomeAlone/1.2.3 (+https://github.com/przemczan/nothomealone)";

function serving(body: unknown, status = 200): { fetch: typeof fetch; headers: Headers[] } {
  const headers: Headers[] = [];
  return {
    headers,
    fetch: (input, init) => {
      headers.push(new Headers(init?.headers));
      expect(input instanceof Request ? input.url : input.toString()).toBe(BUILDS_URL);
      return Promise.resolve(Response.json(body, { status }));
    },
  };
}

const BUILDS = [
  { key: "20260101.pmtiles", size: 1, uploaded: "2026-01-01T09:00:00Z", version: "4.13.0" },
  { key: "20261218.pmtiles", size: 1, uploaded: "2026-12-18T09:00:00Z", version: "4.15.2" },
  { key: "20261219.pmtiles", size: 1, uploaded: "2026-12-19T09:00:00Z", version: "5.0.0" },
  { key: "20240115.pmtiles", size: 1, uploaded: "2024-01-15T09:00:00Z", version: "3.1.0" },
  { key: "not-a-build.pmtiles", size: 1, uploaded: "2026-12-20T09:00:00Z", version: "4.15.2" },
];

describe("HttpMapBuildCatalog", () => {
  it("picks the newest build of tileset schema 4, skipping other majors", async () => {
    const server = serving(BUILDS);
    const catalog = new HttpMapBuildCatalog({ fetch: server.fetch, userAgent: USER_AGENT });
    expect(await catalog.newest()).toEqual({
      url: "https://build.protomaps.com/20261218.pmtiles",
      buildDate: "2026-12-18",
    });
    expect(server.headers[0]?.get("User-Agent")).toBe(USER_AGENT);
  });

  it("throws MapSourceUnavailable when no build has schema 4", async () => {
    const server = serving(BUILDS.filter((build) => !build.version.startsWith("4.")));
    const catalog = new HttpMapBuildCatalog({ fetch: server.fetch, userAgent: USER_AGENT });
    await expect(catalog.newest()).rejects.toBeInstanceOf(MapSourceUnavailable);
  });

  it("throws MapSourceUnavailable when the list can't be read", async () => {
    const failing = new HttpMapBuildCatalog({
      fetch: () => Promise.reject(new TypeError("fetch failed")),
      userAgent: USER_AGENT,
    });
    await expect(failing.newest()).rejects.toBeInstanceOf(MapSourceUnavailable);
    const erroring = new HttpMapBuildCatalog({
      fetch: serving({}, 503).fetch,
      userAgent: USER_AGENT,
    });
    await expect(erroring.newest()).rejects.toBeInstanceOf(MapSourceUnavailable);
    const notAList = new HttpMapBuildCatalog({ fetch: serving({}).fetch, userAgent: USER_AGENT });
    await expect(notAList.newest()).rejects.toBeInstanceOf(MapSourceUnavailable);
  });

  it("asks for the schema the pinned @protomaps/basemaps style draws", () => {
    // Styles 5 draw tiles 4 (Protomaps' CHANGELOG); raising one without the other fails here.
    const schemaOfStyle: Readonly<Record<string, number>> = { "5": 4 };
    const manifest = z
      .object({ dependencies: z.record(z.string(), z.string()) })
      .parse(
        JSON.parse(readFileSync(new URL("../../../../../package.json", import.meta.url), "utf8")),
      );
    const styleMajor = manifest.dependencies["@protomaps/basemaps"]?.split(".")[0] ?? "";
    expect(schemaOfStyle[styleMajor]).toBe(TILESET_SCHEMA_MAJOR);
  });

  describe("with an override URL", () => {
    const fixture = buildFixture();

    it("answers that build, its day read from its metadata", async () => {
      const url = "https://maps.example/copy.pmtiles";
      const server = fakeArchiveServer(fixture.bytes, url);
      const catalog = new HttpMapBuildCatalog({
        fetch: server.fetch,
        userAgent: USER_AGENT,
        overrideUrl: url,
      });
      expect(await catalog.newest()).toEqual({ url, buildDate: "2026-12-18" });
      expect(server.requests.every((r) => r.headers.get("User-Agent") === USER_AGENT)).toBe(true);
    });

    it("takes the day from the file name, else today, when the metadata has none", async () => {
      const withoutDate = buildFixture({ metadata: { name: "Copy" } });
      const named = "https://maps.example/20250302.pmtiles";
      const unnamed = "https://maps.example/copy.pmtiles";
      const clock = new FakeClock("2026-12-19T10:00:00Z");
      for (const [url, buildDate] of [
        [named, "2025-03-02"],
        [unnamed, "2026-12-19"],
      ] as const) {
        const server = fakeArchiveServer(withoutDate.bytes, url);
        const catalog = new HttpMapBuildCatalog({
          fetch: server.fetch,
          userAgent: USER_AGENT,
          overrideUrl: url,
          clock,
        });
        expect(await catalog.newest()).toEqual({ url, buildDate });
      }
    });

    it("refuses a copy whose metadata names another tileset schema", async () => {
      const url = "https://maps.example/copy.pmtiles";
      const older = buildFixture({ metadata: { ...FIXTURE_METADATA, version: "3.7.1" } });
      const catalog = new HttpMapBuildCatalog({
        fetch: fakeArchiveServer(older.bytes, url).fetch,
        userAgent: USER_AGENT,
        overrideUrl: url,
      });
      await expect(catalog.newest()).rejects.toThrow("tileset schema 3.7.1");
    });

    it("throws MapSourceUnavailable when the copy can't be reached", async () => {
      const server = fakeArchiveServer(fixture.bytes, "https://maps.example/other.pmtiles");
      const catalog = new HttpMapBuildCatalog({
        fetch: server.fetch,
        userAgent: USER_AGENT,
        overrideUrl: "https://maps.example/copy.pmtiles",
      });
      await expect(catalog.newest()).rejects.toBeInstanceOf(MapSourceUnavailable);
    });
  });
});
