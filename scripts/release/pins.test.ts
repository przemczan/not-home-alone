import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  checkBasemapsVersion,
  checkBetterSqlite3Version,
  loadPins,
  mapAssetsArchiveUrl,
  parsePins,
  PinsError,
  type Pins,
} from "./pins.ts";

const HASH = "a".repeat(64);
const COMMIT = "b".repeat(40);
const pins: Pins = {
  node: { version: "24.24.0", sha256: { x64: HASH, arm64: HASH } },
  betterSqlite3: { version: "13.2.0", prebuildSha256: { x64: HASH, arm64: HASH } },
  ffmpeg: { version: "9.1", sourceSha256: HASH },
  zlib: { version: "1.4", sourceSha256: HASH },
  ffmpegBuildContainer: { image: "debian:bullseye", digest: `sha256:${HASH}` },
  mapAssets: {
    pairsWithBasemaps: "5.7.2",
    commit: COMMIT,
    archive: `https://codeload.github.com/protomaps/basemaps-assets/tar.gz/${COMMIT}`,
    archiveSha256: HASH,
  },
};

async function serverManifest(): Promise<unknown> {
  const manifest: unknown = JSON.parse(
    await readFile(new URL("../../apps/server/package.json", import.meta.url), "utf8"),
  );
  return manifest;
}

describe("parsePins", () => {
  it("reads the committed pins", async () => {
    const committed = await loadPins();

    expect(committed.node.version).toMatch(/^24\./);
    expect(committed.ffmpeg.version).toBe("9.1");
    expect(committed.zlib.version).toBe("1.4");
    expect(committed.ffmpegBuildContainer.image).toBe("debian:bullseye");
    expect(committed.mapAssets.archive).toBe(mapAssetsArchiveUrl(committed.mapAssets.commit));
  });

  it("reads well-formed pins", () => {
    expect(parsePins(structuredClone(pins))).toEqual(pins);
  });

  it("refuses a missing or malformed hash", () => {
    const missing = { ...pins, node: { version: "24.24.0", sha256: { x64: HASH } } };
    const malformed = {
      ...pins,
      node: { version: "24.24.0", sha256: { x64: HASH, arm64: "ABC" } },
    };

    expect(() => parsePins(missing)).toThrow("pins.node.sha256.arm64 is missing");
    expect(() => parsePins(malformed)).toThrow(
      /pins\.node\.sha256\.arm64 must be a lower-case SHA-256/,
    );
  });

  it("refuses a missing or malformed source pin", () => {
    const missing = { ...pins, zlib: { version: "1.4" } };
    const badVersion = { ...pins, ffmpeg: { version: "9", sourceSha256: HASH } };
    const badHash = { ...pins, ffmpeg: { version: "9.1", sourceSha256: "ABC" } };

    expect(() => parsePins(missing)).toThrow("pins.zlib.sourceSha256 is missing");
    expect(() => parsePins(badVersion)).toThrow(
      "pins.ffmpeg.version must be a version such as 9.1",
    );
    expect(() => parsePins(badHash)).toThrow(
      /pins\.ffmpeg\.sourceSha256 must be a lower-case SHA-256/,
    );
  });

  it("refuses a build container without a digest or with a malformed one", () => {
    const missing = { ...pins, ffmpegBuildContainer: { image: "debian:bullseye" } };
    const malformed = {
      ...pins,
      ffmpegBuildContainer: { image: "debian:bullseye", digest: HASH },
    };
    const untagged = {
      ...pins,
      ffmpegBuildContainer: { image: "debian", digest: `sha256:${HASH}` },
    };

    expect(() => parsePins(missing)).toThrow("pins.ffmpegBuildContainer.digest is missing");
    expect(() => parsePins(malformed)).toThrow(
      /pins\.ffmpegBuildContainer\.digest must be a digest/,
    );
    expect(() => parsePins(untagged)).toThrow(
      /pins\.ffmpegBuildContainer\.image must be an image name with a tag/,
    );
  });
});

describe("the map assets pin", () => {
  it("refuses a short commit, or an archive of another commit", () => {
    const short = { ...pins, mapAssets: { ...pins.mapAssets, commit: "b".repeat(7) } };
    const otherArchive = {
      ...pins,
      mapAssets: { ...pins.mapAssets, archive: mapAssetsArchiveUrl("c".repeat(40)) },
    };
    const noPair = {
      ...pins,
      mapAssets: { commit: COMMIT, archive: pins.mapAssets.archive, archiveSha256: HASH },
    };

    expect(() => parsePins(short)).toThrow(/pins\.mapAssets\.commit must be a full commit id/);
    expect(() => parsePins(otherArchive)).toThrow(
      `pins.mapAssets.archive must be ${mapAssetsArchiveUrl(COMMIT)}`,
    );
    expect(() => parsePins(noPair)).toThrow("pins.mapAssets.pairsWithBasemaps is missing");
  });

  it("goes with the @protomaps/basemaps the server builds the style with", async () => {
    const committed = await loadPins();

    const server = await serverManifest();

    expect(() => checkBasemapsVersion(committed, server)).not.toThrow();
  });

  it("fails when the server's @protomaps/basemaps is bumped alone", () => {
    const server = { dependencies: { "@protomaps/basemaps": "5.8.0" } };

    expect(() => checkBasemapsVersion(pins, server)).toThrow(PinsError);
    expect(() => checkBasemapsVersion(pins, server)).toThrow(
      /depends on @protomaps\/basemaps 5\.8\.0, but scripts\/release\/pins\.json pins map assets for 5\.7\.2/,
    );
  });
});

describe("checkBetterSqlite3Version", () => {
  it("passes when the server depends on the pinned version", async () => {
    const server = await serverManifest();

    const committed = await loadPins();

    expect(() => checkBetterSqlite3Version(committed, server)).not.toThrow();
  });

  it("fails when the server depends on another version", () => {
    const server = { dependencies: { "better-sqlite3": "13.3.0" } };

    expect(() => checkBetterSqlite3Version(pins, server)).toThrow(PinsError);
    expect(() => checkBetterSqlite3Version(pins, server)).toThrow(
      /depends on better-sqlite3 13\.3\.0, but scripts\/release\/pins\.json pins 13\.2\.0/,
    );
  });
});
