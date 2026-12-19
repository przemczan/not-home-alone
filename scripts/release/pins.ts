import type { Architecture } from "./architecture.ts";
import { jsonField, readJson } from "./json.ts";

/**
 * What a release bundles, pinned in scripts/release/pins.json. Node's hashes are those of
 * `node-v<version>-linux-<arch>.tar.gz` in nodejs.org's `SHASUMS256.txt`; better-sqlite3's are
 * those of `prebuilds/linux-<arch>.node` in its npm package, which ships its prebuilt binaries.
 * ffmpeg's and zlib's are those of their source tarballs, `ffmpeg-<version>.tar.xz` and
 * `zlib-<version>.tar.gz`, which scripts/release/ffmpeg/build-ffmpeg.sh builds from, for both
 * architectures, in the build container `ffmpegBuildContainer` pins by its index digest
 * (docs/installation/decisions/0023-bundled-ffmpeg.md). `mapAssets` pins the commit of
 * protomaps/basemaps-assets whose fonts and sprites the family map's style uses, and the SHA-256 of
 * GitHub's tarball of it, beside the `@protomaps/basemaps` version that builds the style, so the two
 * are bumped together (docs/location/maps.md).
 */
export interface Pins {
  readonly node: {
    readonly version: string;
    readonly sha256: Readonly<Record<Architecture, string>>;
  };
  readonly betterSqlite3: {
    readonly version: string;
    readonly prebuildSha256: Readonly<Record<Architecture, string>>;
  };
  readonly ffmpeg: SourcePin;
  readonly zlib: SourcePin;
  readonly ffmpegBuildContainer: ContainerImagePin;
  readonly mapAssets: MapAssetsPin;
}

/** A commit of protomaps/basemaps-assets, its archive, and the style package it goes with. */
export interface MapAssetsPin {
  /** The `@protomaps/basemaps` version whose style names these fonts and sprites. */
  readonly pairsWithBasemaps: string;
  /** The full commit id. */
  readonly commit: string;
  /** GitHub's tarball of the commit, {@link mapAssetsArchiveUrl}. */
  readonly archive: string;
  readonly archiveSha256: string;
}

/** A source tarball, pinned by its version and SHA-256. */
export interface SourcePin {
  readonly version: string;
  readonly sourceSha256: string;
}

/** A container image, by its name and the digest of its index, which pins it for every platform. */
export interface ContainerImagePin {
  readonly image: string;
  readonly digest: string;
}

export const pinsFile = new URL("./pins.json", import.meta.url);

const VERSION = /^\d+\.\d+\.\d+$/;
// ffmpeg and zlib name their releases with two parts, such as 9.1, or three.
const SOURCE_VERSION = /^\d+\.\d+(\.\d+)?$/;
const SHA256 = /^[0-9a-f]{64}$/;
const IMAGE = /^[a-z0-9]+([._/-][a-z0-9]+)*:[\w][\w.-]*$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const HTTPS_URL = /^https:\/\/\S+$/;

/** GitHub's tarball of a commit of protomaps/basemaps-assets. */
export function mapAssetsArchiveUrl(commit: string): string {
  return `https://codeload.github.com/protomaps/basemaps-assets/tar.gz/${commit}`;
}

export class PinsError extends Error {
  override readonly name = "PinsError";
}

function text(value: unknown, key: string, path: string, pattern: RegExp, what: string): string {
  const found = jsonField(value, key, path);
  if (typeof found !== "string" || !pattern.test(found)) {
    throw new PinsError(`${path}.${key} must be ${what}`);
  }
  return found;
}

function hashes(value: unknown, key: string, path: string): Record<Architecture, string> {
  const found = jsonField(value, key, path);
  const read = (architecture: Architecture): string =>
    text(found, architecture, `${path}.${key}`, SHA256, "a lower-case SHA-256 in hex");
  return { x64: read("x64"), arm64: read("arm64") };
}

function sourcePin(json: unknown, key: string): SourcePin {
  const pin = jsonField(json, key, "pins");
  return {
    version: text(pin, "version", `pins.${key}`, SOURCE_VERSION, "a version such as 9.1"),
    sourceSha256: text(pin, "sourceSha256", `pins.${key}`, SHA256, "a lower-case SHA-256 in hex"),
  };
}

function containerImagePin(json: unknown, key: string): ContainerImagePin {
  const pin = jsonField(json, key, "pins");
  return {
    image: text(
      pin,
      "image",
      `pins.${key}`,
      IMAGE,
      "an image name with a tag, such as debian:bullseye",
    ),
    digest: text(pin, "digest", `pins.${key}`, DIGEST, "a digest such as sha256:<64 hex digits>"),
  };
}

function mapAssetsPin(json: unknown): MapAssetsPin {
  const pin = jsonField(json, "mapAssets", "pins");
  const path = "pins.mapAssets";
  const commit = text(pin, "commit", path, COMMIT, "a full commit id, 40 lower-case hex digits");
  const archive = text(pin, "archive", path, HTTPS_URL, "an https URL");
  if (archive !== mapAssetsArchiveUrl(commit)) {
    throw new PinsError(
      `${path}.archive must be ${mapAssetsArchiveUrl(commit)}, the commit's tarball`,
    );
  }
  return {
    pairsWithBasemaps: text(pin, "pairsWithBasemaps", path, VERSION, "a version such as 5.7.2"),
    commit,
    archive,
    archiveSha256: text(pin, "archiveSha256", path, SHA256, "a lower-case SHA-256 in hex"),
  };
}

/** Reads and checks the pins; throws, naming the first bad field, when they are not well formed. */
export function parsePins(json: unknown): Pins {
  const node = jsonField(json, "node", "pins");
  const betterSqlite3 = jsonField(json, "betterSqlite3", "pins");
  return {
    node: {
      version: text(node, "version", "pins.node", VERSION, "a version such as 24.11.0"),
      sha256: hashes(node, "sha256", "pins.node"),
    },
    betterSqlite3: {
      version: text(
        betterSqlite3,
        "version",
        "pins.betterSqlite3",
        VERSION,
        "a version such as 13.2.0",
      ),
      prebuildSha256: hashes(betterSqlite3, "prebuildSha256", "pins.betterSqlite3"),
    },
    ffmpeg: sourcePin(json, "ffmpeg"),
    zlib: sourcePin(json, "zlib"),
    ffmpegBuildContainer: containerImagePin(json, "ffmpegBuildContainer"),
    mapAssets: mapAssetsPin(json),
  };
}

export async function loadPins(file: URL | string = pinsFile): Promise<Pins> {
  return parsePins(await readJson(file));
}

/** Fails when the server depends on another better-sqlite3 than the one whose prebuilds are pinned. */
export function checkBetterSqlite3Version(pins: Pins, serverManifest: unknown): void {
  const dependencies = jsonField(serverManifest, "dependencies", "the server's package.json");
  const wanted = jsonField(dependencies, "better-sqlite3", "the server's dependencies");
  if (wanted !== pins.betterSqlite3.version) {
    throw new PinsError(
      `The server depends on better-sqlite3 ${String(wanted)}, but scripts/release/pins.json pins ` +
        `${pins.betterSqlite3.version}: update the pinned version and its prebuild hashes.`,
    );
  }
}

/**
 * Fails when the server builds the map's style with another `@protomaps/basemaps` than the one the
 * pinned fonts and sprites go with: one is never bumped without the other.
 */
export function checkBasemapsVersion(pins: Pins, serverManifest: unknown): void {
  const dependencies = jsonField(serverManifest, "dependencies", "the server's package.json");
  const wanted = jsonField(dependencies, "@protomaps/basemaps", "the server's dependencies");
  if (wanted !== pins.mapAssets.pairsWithBasemaps) {
    throw new PinsError(
      `The server depends on @protomaps/basemaps ${String(wanted)}, but scripts/release/pins.json ` +
        `pins map assets for ${pins.mapAssets.pairsWithBasemaps}: pin the basemaps-assets commit ` +
        `that goes with it, its archive's SHA-256 and mapAssets.pairsWithBasemaps.`,
    );
  }
}
