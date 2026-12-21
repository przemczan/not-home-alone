import { execFileSync } from "node:child_process";
import { access, chmod, copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import type { Architecture } from "./architecture.ts";
import { checkHash } from "./download.ts";
import { manifestVersion } from "./json.ts";
import { KEYS_FILE, loadPinnedKeys } from "./keys.ts";
import type { Pins } from "./pins.ts";

/** The tarball's one top folder, and its name without `.tar.gz`. */
export function releaseName(version: string, architecture: Architecture): string {
  return `nothomealone-${version}-linux-${architecture}`;
}

/**
 * What the top folder must hold. Unpacked into `/opt/nothomealone/<version>/`, it puts Node at
 * `/opt/nothomealone/<version>/node/` (docs/installation/decisions/0003-bundled-node.md) and
 * ffmpeg beside it at `/opt/nothomealone/<version>/ffmpeg/`, where the server looks for it
 * (docs/installation/decisions/0023-bundled-ffmpeg.md). The map's fonts and sprites are in
 * `map-assets/`, which the server serves at `/map-assets/` (scripts/release/map-assets.ts).
 */
export const requiredEntries = [
  "ARCH",
  "COMMIT",
  "VERSION",
  "installer/install.sh",
  "deploy/bin/nothomealone",
  "deploy/systemd/nothomealone.service",
  "deploy/systemd/nothomealone-update.service",
  "deploy/systemd/nothomealone-update-apply.service",
  "deploy/systemd/nothomealone-update-git-check.service",
  "deploy/systemd/nothomealone-update-build.service",
  "deploy/systemd/nothomealone-update-switch.service",
  "deploy/polkit/50-nothomealone-update.rules",
  "deploy/sysusers/nothomealone.conf",
  "ffmpeg/CONFIGURATION.txt",
  "ffmpeg/LICENSE",
  "ffmpeg/LICENSE.zlib",
  "ffmpeg/bin/ffmpeg",
  "ffmpeg/bin/ffprobe",
  "helper/main.js",
  "map-assets/LICENSES/basemaps-assets-README.md",
  "map-assets/LICENSES/fonts-OFL.txt",
  "map-assets/LICENSES/sprites-MIT.txt",
  "map-assets/fonts/Noto Sans Regular/0-255.pbf",
  "map-assets/sprites/v4/light.json",
  "node/LICENSE",
  "node/bin/node",
  "release-signing-keys/keys.json",
  "server/package.json",
  "server/dist/main.js",
  "server/dist/web/index.html",
  "server/drizzle/meta/_journal.json",
  "server/node_modules/better-sqlite3",
] as const;

/**
 * The deploy files the release carries, from the repository's `deploy/` folder, each with its mode:
 * what the installer installs (docs/installation/install-script.md).
 */
export const deployFiles = [
  { path: "bin/nothomealone", mode: 0o755 },
  { path: "systemd/nothomealone.service", mode: 0o644 },
  { path: "systemd/nothomealone-update.service", mode: 0o644 },
  { path: "systemd/nothomealone-update-apply.service", mode: 0o644 },
  { path: "systemd/nothomealone-update-git-check.service", mode: 0o644 },
  { path: "systemd/nothomealone-update-build.service", mode: 0o644 },
  { path: "systemd/nothomealone-update-switch.service", mode: 0o644 },
  { path: "polkit/50-nothomealone-update.rules", mode: 0o644 },
  { path: "sysusers/nothomealone.conf", mode: 0o644 },
  { path: "proxy/caddy-site.caddyfile", mode: 0o644 },
  { path: "proxy/Caddyfile.example", mode: 0o644 },
  { path: "proxy/nginx.conf.example", mode: 0o644 },
  { path: "keys/caddy/caddy-stable-archive-keyring.gpg", mode: 0o644 },
  { path: "keys/caddy/caddy-copr.asc", mode: 0o644 },
] as const;

/** The tarball installer, at the same path in `deploy/` and in the release. */
export const installerPath = "installer/install.sh";

/**
 * The update helper's built code in the release, from `packages/update-helper/dist/`: its
 * JavaScript alone, as root runs it from `/usr/lib/nothomealone/helper/`
 * (docs/installation/updates-and-backups.md#the-helper-service).
 */
export const helperFolder = "helper";

/** The repository the release comes from, `owner/name`, which updates from Settings look in. */
export const repositoryFile = "REPOSITORY";

/** Where the pinned release signing keys are, in `deploy/` and in the release. */
export const pinnedKeysDeployFolder = "keys/release-signing";
export const releaseKeysFolder = "release-signing-keys";

/** The required entries the stage lacks; none when it is complete. */
export async function missingEntries(stage: string): Promise<string[]> {
  const missing: string[] = [];
  for (const entry of requiredEntries) {
    try {
      await access(join(stage, entry));
    } catch {
      missing.push(entry);
    }
  }
  return missing;
}

export async function checkStageLayout(stage: string): Promise<void> {
  const missing = await missingEntries(stage);
  if (missing.length > 0) {
    throw new Error(
      `The release folder ${stage} lacks:\n${missing.map((entry) => `  ${entry}`).join("\n")}`,
    );
  }
}

/** Puts Node's `bin/node` and `LICENSE`, and nothing else of its tarball, in `<stage>/node/`. */
export async function installNode(
  nodeTarball: string,
  stage: string,
  pins: Pins,
  architecture: Architecture,
): Promise<void> {
  const top = `node-v${pins.node.version}-linux-${architecture}`;
  const target = join(stage, "node");
  await mkdir(target, { recursive: true });
  execFileSync(
    "tar",
    [
      "--extract",
      "--gzip",
      "--file",
      nodeTarball,
      "--directory",
      target,
      "--strip-components=1",
      `${top}/bin/node`,
      `${top}/LICENSE`,
    ],
    { stdio: "inherit" },
  );
  await chmod(join(target, "bin", "node"), 0o755);
}

/** What a build of scripts/release/ffmpeg/build.ts holds, by path from it, each with its mode. */
export const ffmpegFiles = [
  { path: "bin/ffmpeg", mode: 0o755 },
  { path: "bin/ffprobe", mode: 0o755 },
  { path: "LICENSE", mode: 0o644 },
  { path: "LICENSE.zlib", mode: 0o644 },
  { path: "CONFIGURATION.txt", mode: 0o644 },
] as const;

/** Fails, naming the first file, when the folder lacks a file of {@link ffmpegFiles}. */
export async function checkFfmpegFolder(folder: string): Promise<void> {
  for (const { path } of ffmpegFiles) {
    try {
      await access(join(folder, path));
    } catch {
      throw new Error(`--ffmpeg-from ${folder} lacks ${path}.`);
    }
  }
}

/**
 * Puts ffmpeg and ffprobe with ffmpeg's LGPL 2.1 licence, zlib's licence and the configure line,
 * and nothing else of the build, in `<stage>/ffmpeg/`.
 */
export async function installFfmpeg(ffmpegBuild: string, stage: string): Promise<void> {
  for (const { path, mode } of ffmpegFiles) {
    await copyInto(join(ffmpegBuild, path), join(stage, "ffmpeg", path), mode);
  }
}

/** better-sqlite3's files the server never loads: its C++ sources, SQLite's, and a local build. */
const betterSqlite3Leftovers = ["binding.gyp", "build", "deps", "src"];

/**
 * Leaves better-sqlite3 with the pinned prebuilt binary for the architecture alone: its other
 * platforms' prebuilds, its sources and any local build (which it would load first) are deleted.
 * Fails when the package isn't the pinned version or its binary isn't the pinned one.
 */
export async function pruneBetterSqlite3(
  packageFolder: string,
  architecture: Architecture,
  pins: Pins,
): Promise<void> {
  const version = await manifestVersion(join(packageFolder, "package.json"), "better-sqlite3");
  if (version !== pins.betterSqlite3.version) {
    throw new Error(
      `The deployed better-sqlite3 is ${version}, but ${pins.betterSqlite3.version} is pinned.`,
    );
  }
  const prebuilds = join(packageFolder, "prebuilds");
  const kept = `linux-${architecture}.node`;
  checkHash(
    await readFile(join(prebuilds, kept)),
    pins.betterSqlite3.prebuildSha256[architecture],
    `better-sqlite3's prebuilds/${kept}`,
  );
  for (const file of await readdir(prebuilds)) {
    if (file !== kept) await rm(join(prebuilds, file), { recursive: true });
  }
  for (const leftover of betterSqlite3Leftovers) {
    await rm(join(packageFolder, leftover), { recursive: true, force: true });
  }
}

/**
 * Copies the release signing keys `deployFolder` pins to `<stage>/release-signing-keys/`, so the
 * installed release trusts them (docs/installation/decisions/0013-release-signing.md). They are
 * checked first; a local build may pin none.
 */
async function copyPinnedKeys(stage: string, deployFolder: string): Promise<void> {
  const from = join(deployFolder, pinnedKeysDeployFolder);
  const to = join(stage, releaseKeysFolder);
  const keys = await loadPinnedKeys(from);
  await mkdir(to, { recursive: true, mode: 0o755 });
  for (const file of [KEYS_FILE, ...keys.map((key) => key.file)]) {
    await copyFile(join(from, file), join(to, file));
    await chmod(join(to, file), 0o644);
  }
}

async function copyInto(from: string, to: string, mode: number): Promise<void> {
  await mkdir(dirname(to), { recursive: true });
  await copyFile(from, to);
  await chmod(to, mode);
}

/** The `.js` files under a folder, by path from it. */
async function javaScriptFiles(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".js"))
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .toSorted();
}

/**
 * Copies the helper's built JavaScript to `<stage>/helper/`, with a package.json that makes Node
 * load it as ES modules, as no other package.json is above it once installed.
 */
async function copyHelper(stage: string, builtHelper: string): Promise<void> {
  const files = await javaScriptFiles(builtHelper);
  if (!files.includes("main.js")) {
    throw new Error(`${builtHelper} has no main.js: build packages/update-helper first.`);
  }
  for (const file of files) {
    await copyInto(join(builtHelper, file), join(stage, helperFolder, file), 0o644);
  }
  await writeFile(join(stage, helperFolder, "package.json"), '{ "type": "module" }\n', {
    mode: 0o644,
  });
}

/**
 * Adds `VERSION`, `ARCH`, `COMMIT`, `REPOSITORY` when the repository is known, `BRANCH` for a
 * development build, `FFMPEG_RECIPE` when known, the installer, the deploy files the release installs and the pinned release
 * signing keys, from `deployFolder`, and the helper's code from `builtHelper`.
 */
export async function writeReleaseFiles(
  stage: string,
  release: {
    readonly version: string;
    readonly architecture: Architecture;
    readonly repository: string | null;
    readonly commit: string;
    readonly branch: string | null;
    /** The hash of the ffmpeg recipe the shipped ffmpeg was built with, or null when unknown. */
    readonly ffmpegRecipe: string | null;
    readonly deployFolder: string;
    readonly builtHelper: string;
  },
): Promise<void> {
  for (const { path, mode } of deployFiles) {
    await copyInto(join(release.deployFolder, path), join(stage, "deploy", path), mode);
  }
  await copyInto(join(release.deployFolder, installerPath), join(stage, installerPath), 0o755);
  await copyPinnedKeys(stage, release.deployFolder);
  await copyHelper(stage, release.builtHelper);
  if (release.repository !== null) {
    await writeFile(join(stage, repositoryFile), `${release.repository}\n`, { mode: 0o644 });
  }
  await writeFile(join(stage, "VERSION"), `${release.version}\n`, { mode: 0o644 });
  await writeFile(join(stage, "ARCH"), `${release.architecture}\n`, { mode: 0o644 });
  await writeFile(join(stage, "COMMIT"), `${release.commit}\n`, { mode: 0o644 });
  if (release.branch !== null) {
    await writeFile(join(stage, "BRANCH"), `${release.branch}\n`, { mode: 0o644 });
  }
  if (release.ffmpegRecipe !== null) {
    await writeFile(join(stage, "FFMPEG_RECIPE"), `${release.ffmpegRecipe}\n`, { mode: 0o644 });
  }
}
