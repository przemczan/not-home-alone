import { execFileSync } from "node:child_process";
import { access, chmod, copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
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
 * `/opt/nothomealone/<version>/node/` (docs/installation/decisions/0003-bundled-node.md).
 */
export const requiredEntries = [
  "ARCH",
  "VERSION",
  "installer/install.sh",
  "deploy/bin/nothomealone",
  "deploy/systemd/nothomealone.service",
  "deploy/sysusers/nothomealone.conf",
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
  { path: "sysusers/nothomealone.conf", mode: 0o644 },
  { path: "proxy/caddy-site.caddyfile", mode: 0o644 },
  { path: "proxy/Caddyfile.example", mode: 0o644 },
  { path: "proxy/nginx.conf.example", mode: 0o644 },
  { path: "keys/caddy/caddy-stable-archive-keyring.gpg", mode: 0o644 },
  { path: "keys/caddy/caddy-copr.asc", mode: 0o644 },
] as const;

/** The tarball installer, at the same path in `deploy/` and in the release. */
export const installerPath = "installer/install.sh";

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

/**
 * Adds `VERSION`, `ARCH`, the installer, the deploy files the release installs and the pinned
 * release signing keys, from `deployFolder`.
 */
export async function writeReleaseFiles(
  stage: string,
  release: {
    readonly version: string;
    readonly architecture: Architecture;
    readonly deployFolder: string;
  },
): Promise<void> {
  for (const { path, mode } of deployFiles) {
    await copyInto(join(release.deployFolder, path), join(stage, "deploy", path), mode);
  }
  await copyInto(join(release.deployFolder, installerPath), join(stage, installerPath), 0o755);
  await copyPinnedKeys(stage, release.deployFolder);
  await writeFile(join(stage, "VERSION"), `${release.version}\n`, { mode: 0o644 });
  await writeFile(join(stage, "ARCH"), `${release.architecture}\n`, { mode: 0o644 });
}
