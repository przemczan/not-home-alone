// Builds the release's minimal ffmpeg and ffprobe for each architecture asked, in the build
// container of ./Containerfile, and keeps each build in .cache/release/ffmpeg/<arch>-<key>/, where a
// later build with the same key finds it (docs/installation/decisions/0023-bundled-ffmpeg.md). Both
// architectures are built on an x64 machine, arm64 cross-built. The container runtime is docker,
// or the one CONTAINER_RUNTIME names, such as podman.
//
//   node scripts/release/ffmpeg/build.ts --arch x64|arm64 [--arch …]
//   node scripts/release/ffmpeg/build.ts --cache-key   (prints the key, for CI's cache)
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, readFile, rename, rm } from "node:fs/promises";
import { userInfo } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { architectures, isArchitecture, type Architecture } from "../architecture.ts";
import { downloadPinned } from "../download.ts";
import { loadPins, type Pins } from "../pins.ts";

const repository = fileURLToPath(new URL("../../../", import.meta.url));
const recipeFolder = fileURLToPath(new URL("./", import.meta.url));
/** The builds by architecture and key, and the source tarballs they are built from. */
export const ffmpegCacheFolder = join(repository, ".cache", "release", "ffmpeg");
const sourcesFolder = join(ffmpegCacheFolder, "sources");
/** What makes a build: a change to any of them is a new key. */
const recipeFiles = ["build-ffmpeg.sh", "Containerfile"] as const;

/** A source tarball a release builds ffmpeg from, and ships as a Release asset. */
export interface SourceTarball {
  /** The file's name, as a Release asset and in SHA256SUMS. */
  readonly name: string;
  readonly url: string;
  readonly sha256: string;
}

export function ffmpegSourceTarballs(pins: Pins): SourceTarball[] {
  const ffmpeg = `ffmpeg-${pins.ffmpeg.version}.tar.xz`;
  const zlib = `zlib-${pins.zlib.version}.tar.gz`;
  return [
    {
      name: ffmpeg,
      url: `https://ffmpeg.org/releases/${ffmpeg}`,
      sha256: pins.ffmpeg.sourceSha256,
    },
    { name: zlib, url: `https://zlib.net/fossils/${zlib}`, sha256: pins.zlib.sourceSha256 },
  ];
}

/**
 * The key of a build: a hash of the ffmpeg, zlib and build container pins, the build script and
 * the Containerfile, so the same inputs find the same cached build, here and in CI's cache.
 */
export function ffmpegBuildKey(pins: Pins, recipe: Readonly<Record<string, Uint8Array>>): string {
  const hash = createHash("sha256");
  hash.update(
    JSON.stringify({
      ffmpeg: pins.ffmpeg,
      zlib: pins.zlib,
      container: pins.ffmpegBuildContainer,
    }),
  );
  for (const name of Object.keys(recipe).toSorted()) {
    hash.update(`\0${name}\0`).update(recipe[name] ?? new Uint8Array());
  }
  return hash.digest("hex").slice(0, 16);
}

async function readRecipe(): Promise<Record<string, Uint8Array>> {
  const files = await Promise.all(
    recipeFiles.map(async (name) => [name, await readFile(join(recipeFolder, name))] as const),
  );
  return Object.fromEntries(files);
}

export async function currentFfmpegBuildKey(pins: Pins): Promise<string> {
  return ffmpegBuildKey(pins, await readRecipe());
}

/** The folder a build of the architecture and key is kept in. */
export function ffmpegBuildFolder(architecture: Architecture, key: string): string {
  return join(ffmpegCacheFolder, `${architecture}-${key}`);
}

/** Downloads the source tarballs, each checked against its pinned SHA-256, and gives their paths. */
export async function downloadFfmpegSources(pins: Pins): Promise<string[]> {
  const files: string[] = [];
  for (const source of ffmpegSourceTarballs(pins)) {
    const file = join(sourcesFolder, source.name);
    await downloadPinned(source.url, file, source.sha256);
    files.push(file);
  }
  return files;
}

function containerRuntime(): string {
  return process.env["CONTAINER_RUNTIME"] ?? "docker";
}

function runtime(args: readonly string[]): void {
  execFileSync(containerRuntime(), args, { cwd: repository, stdio: "inherit" });
}

/** Runs the build as the caller's user, so the cached files are theirs, not root's. */
function userOptions(): string[] {
  if (basename(containerRuntime()) === "podman") return ["--userns=keep-id"];
  const { uid, gid } = userInfo();
  return ["--user", `${String(uid)}:${String(gid)}`];
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Builds ffmpeg for the architecture, or finds the build already cached under its key, and gives
 * the build's folder: bin/ffmpeg, bin/ffprobe, LICENSE, LICENSE.zlib and CONFIGURATION.txt.
 */
export async function buildFfmpeg(pins: Pins, architecture: Architecture): Promise<string> {
  const key = await currentFfmpegBuildKey(pins);
  const folder = ffmpegBuildFolder(architecture, key);
  if (await exists(join(folder, "CONFIGURATION.txt"))) {
    process.stdout.write(`ffmpeg for ${architecture}: cached in ${folder}\n`);
    return folder;
  }
  await downloadFfmpegSources(pins);
  const image = `nothomealone-ffmpeg-build:${key}`;
  const { image: base, digest } = pins.ffmpegBuildContainer;
  runtime([
    "build",
    "--platform",
    "linux/amd64",
    "--build-arg",
    `BASE=${base}@${digest}`,
    "--tag",
    image,
    "--file",
    join(recipeFolder, "Containerfile"),
    recipeFolder,
  ]);
  // Built into a partial folder, so a build that fails halfway is never taken for a cached one.
  const partial = `${folder}.partial`;
  await rm(partial, { recursive: true, force: true });
  await mkdir(partial, { recursive: true });
  runtime([
    "run",
    "--rm",
    "--platform",
    "linux/amd64",
    ...userOptions(),
    "--volume",
    `${sourcesFolder}:/sources:ro`,
    "--volume",
    `${partial}:/out`,
    "--env",
    `FFMPEG_VERSION=${pins.ffmpeg.version}`,
    "--env",
    `FFMPEG_SHA256=${pins.ffmpeg.sourceSha256}`,
    "--env",
    `ZLIB_VERSION=${pins.zlib.version}`,
    "--env",
    `ZLIB_SHA256=${pins.zlib.sourceSha256}`,
    image,
    "--arch",
    architecture,
    "--sources",
    "/sources",
    "/out",
  ]);
  await rm(folder, { recursive: true, force: true });
  await rename(partial, folder);
  return folder;
}

const USAGE =
  "Usage: node scripts/release/ffmpeg/build.ts --arch x64|arm64 [--arch …] | --cache-key";

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        arch: { type: "string", multiple: true, default: [] },
        "cache-key": { type: "boolean", default: false },
      },
      allowPositionals: false,
      strict: true,
    }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  const pins = await loadPins();
  if (values["cache-key"]) {
    process.stdout.write(`${await currentFfmpegBuildKey(pins)}\n`);
    return 0;
  }
  const wanted = values.arch;
  if (wanted.length === 0 || !wanted.every(isArchitecture)) {
    process.stderr.write(`Give --arch ${architectures.join(" or ")}\n${USAGE}\n`);
    return 2;
  }
  for (const architecture of wanted) {
    process.stdout.write(`Built ${await buildFfmpeg(pins, architecture)}\n`);
  }
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = await main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
