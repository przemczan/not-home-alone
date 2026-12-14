import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { checkBetterSqlite3Version, loadPins, parsePins, PinsError, type Pins } from "./pins.ts";

const HASH = "a".repeat(64);
const pins: Pins = {
  node: { version: "24.24.0", sha256: { x64: HASH, arm64: HASH } },
  betterSqlite3: { version: "13.2.0", prebuildSha256: { x64: HASH, arm64: HASH } },
  ffmpeg: { version: "9.1", sourceSha256: HASH },
  zlib: { version: "1.4", sourceSha256: HASH },
  ffmpegBuildContainer: { image: "debian:bullseye", digest: `sha256:${HASH}` },
};

describe("parsePins", () => {
  it("reads the committed pins", async () => {
    const committed = await loadPins();

    expect(committed.node.version).toMatch(/^24\./);
    expect(committed.ffmpeg.version).toBe("9.1");
    expect(committed.zlib.version).toBe("1.4");
    expect(committed.ffmpegBuildContainer.image).toBe("debian:bullseye");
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

describe("checkBetterSqlite3Version", () => {
  it("passes when the server depends on the pinned version", async () => {
    const server: unknown = JSON.parse(
      await readFile(new URL("../../apps/server/package.json", import.meta.url), "utf8"),
    );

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
