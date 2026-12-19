import { describe, expect, it } from "vitest";
import type { Pins } from "../pins.ts";
import { ffmpegBuildFolder, ffmpegBuildKey, ffmpegSourceTarballs } from "./build.ts";

const HASH = "a".repeat(64);
const pins: Pins = {
  node: { version: "24.24.0", sha256: { x64: HASH, arm64: HASH } },
  betterSqlite3: { version: "13.2.0", prebuildSha256: { x64: HASH, arm64: HASH } },
  ffmpeg: { version: "9.1", sourceSha256: "b".repeat(64) },
  zlib: { version: "1.4", sourceSha256: "c".repeat(64) },
  ffmpegBuildContainer: { image: "debian:bullseye", digest: `sha256:${"d".repeat(64)}` },
  mapAssets: {
    pairsWithBasemaps: "5.7.2",
    commit: "e".repeat(40),
    archive: `https://codeload.github.com/protomaps/basemaps-assets/tar.gz/${"e".repeat(40)}`,
    archiveSha256: HASH,
  },
};
const recipe = {
  "build-ffmpeg.sh": Buffer.from("the build script"),
  Containerfile: Buffer.from("the build container"),
};

describe("ffmpegBuildKey", () => {
  it("is the same for the same pins and recipe, whatever else is pinned", () => {
    const otherNode = { ...pins, node: { version: "24.25.0", sha256: pins.node.sha256 } };

    expect(ffmpegBuildKey(pins, recipe)).toMatch(/^[0-9a-f]{16}$/);
    expect(ffmpegBuildKey(otherNode, { ...recipe })).toBe(ffmpegBuildKey(pins, recipe));
  });

  it("changes with ffmpeg's, zlib's or the build container's pin", () => {
    const key = ffmpegBuildKey(pins, recipe);

    expect(
      ffmpegBuildKey({ ...pins, ffmpeg: { ...pins.ffmpeg, version: "9.2" } }, recipe),
    ).not.toBe(key);
    expect(
      ffmpegBuildKey({ ...pins, zlib: { ...pins.zlib, sourceSha256: HASH } }, recipe),
    ).not.toBe(key);
    expect(
      ffmpegBuildKey(
        { ...pins, ffmpegBuildContainer: { image: "debian:bullseye", digest: `sha256:${HASH}` } },
        recipe,
      ),
    ).not.toBe(key);
  });

  it("changes with the build script or the Containerfile", () => {
    const key = ffmpegBuildKey(pins, recipe);

    expect(ffmpegBuildKey(pins, { ...recipe, "build-ffmpeg.sh": Buffer.from("changed") })).not.toBe(
      key,
    );
    expect(ffmpegBuildKey(pins, { ...recipe, Containerfile: Buffer.from("changed") })).not.toBe(
      key,
    );
  });
});

describe("ffmpegBuildFolder", () => {
  it("keeps each architecture's build under its key in .cache/release/ffmpeg", () => {
    expect(ffmpegBuildFolder("arm64", "0123456789abcdef")).toMatch(
      /\/\.cache\/release\/ffmpeg\/arm64-0123456789abcdef$/,
    );
  });
});

describe("ffmpegSourceTarballs", () => {
  it("names ffmpeg's and zlib's pinned source tarballs, where they are downloaded from", () => {
    expect(ffmpegSourceTarballs(pins)).toEqual([
      {
        name: "ffmpeg-9.1.tar.xz",
        url: "https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz",
        sha256: "b".repeat(64),
      },
      {
        name: "zlib-1.4.tar.gz",
        url: "https://zlib.net/fossils/zlib-1.4.tar.gz",
        sha256: "c".repeat(64),
      },
    ]);
  });
});
