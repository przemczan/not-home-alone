import type { Architecture } from "./architecture.ts";
import { jsonField, readJson } from "./json.ts";

/**
 * What a release bundles, pinned in scripts/release/pins.json. Node's hashes are those of
 * `node-v<version>-linux-<arch>.tar.gz` in nodejs.org's `SHASUMS256.txt`; better-sqlite3's are
 * those of `prebuilds/linux-<arch>.node` in its npm package, which ships its prebuilt binaries.
 * ffmpeg's and zlib's are those of their source tarballs, `ffmpeg-<version>.tar.xz` and
 * `zlib-<version>.tar.gz`, which scripts/release/ffmpeg/build-ffmpeg.sh builds from.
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
}

/** A source tarball, pinned by its version and SHA-256. */
export interface SourcePin {
  readonly version: string;
  readonly sourceSha256: string;
}

export const pinsFile = new URL("./pins.json", import.meta.url);

const VERSION = /^\d+\.\d+\.\d+$/;
// ffmpeg and zlib name their releases with two parts, such as 9.1, or three.
const SOURCE_VERSION = /^\d+\.\d+(\.\d+)?$/;
const SHA256 = /^[0-9a-f]{64}$/;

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
