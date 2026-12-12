import { execFileSync } from "node:child_process";
import { access, chmod, copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Architecture } from "./architecture.ts";
import { checkHash } from "./download.ts";
import { manifestVersion } from "./json.ts";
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
  "deploy/systemd/nothomealone.service",
  "deploy/sysusers/nothomealone.conf",
  "node/LICENSE",
  "node/bin/node",
  "server/package.json",
  "server/dist/main.js",
  "server/dist/web/index.html",
  "server/drizzle/meta/_journal.json",
  "server/node_modules/better-sqlite3",
] as const;

/** The deploy files the release carries, from the repository's `deploy/` folder. */
export const deployFiles = ["systemd/nothomealone.service", "sysusers/nothomealone.conf"] as const;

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

/** Adds `VERSION`, `ARCH` and the deploy files the release installs from `deployFolder`. */
export async function writeReleaseFiles(
  stage: string,
  release: {
    readonly version: string;
    readonly architecture: Architecture;
    readonly deployFolder: string;
  },
): Promise<void> {
  for (const file of deployFiles) {
    await mkdir(dirname(join(stage, "deploy", file)), { recursive: true });
    await copyFile(join(release.deployFolder, file), join(stage, "deploy", file));
    await chmod(join(stage, "deploy", file), 0o644);
  }
  await writeFile(join(stage, "VERSION"), `${release.version}\n`, { mode: 0o644 });
  await writeFile(join(stage, "ARCH"), `${release.architecture}\n`, { mode: 0o644 });
}
