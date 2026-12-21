// Builds nothomealone-<version>-linux-<arch>.tar.gz for each architecture asked, on an x64 Linux
// machine with docker (or the CONTAINER_RUNTIME it names): Node and better-sqlite3 come prebuilt and
// pinned, and pnpm installs the other native packages for the target
// (docs/installation/decisions/0003-bundled-node.md). ffmpeg is built from its pinned sources in
// the build container of scripts/release/ffmpeg/, arm64 cross-built, and cached between builds
// (docs/installation/decisions/0023-bundled-ffmpeg.md); its source tarballs go into the output
// folder too, as Release assets. The map's fonts and sprites, the same for every architecture, are
// built once from their pinned archive and put in each tarball's `map-assets/`
// (scripts/release/map-assets.ts).
//
//   node scripts/release/build-tarball.ts --arch x64|arm64 [--arch …] [--version X.Y.Z] [--out dist/release]
//     [--repository owner/name]   (GITHUB_REPOSITORY's by default; none for a local build)
//     [--commit <sha>]            (HEAD's by default)
//     [--branch <name>]           (a development build's, from app-versions.ts --dev; none for a release)
import { execFileSync } from "node:child_process";
import { chmod, copyFile, mkdir, realpath, rm } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkArchitecture, type Architecture } from "./architecture.ts";
import { ArgumentsError, BUILD_USAGE, parseBuildArguments } from "./arguments.ts";
import { downloadPinned } from "./download.ts";
import { buildFfmpeg, downloadFfmpegSources } from "./ffmpeg/build.ts";
import { manifestVersion, readJson } from "./json.ts";
import { buildMapAssets, installMapAssets } from "./map-assets.ts";
import { checkBasemapsVersion, checkBetterSqlite3Version, loadPins, type Pins } from "./pins.ts";
import {
  checkStageLayout,
  installFfmpeg,
  installNode,
  pruneBetterSqlite3,
  releaseName,
  writeReleaseFiles,
} from "./stage.ts";

const repository = fileURLToPath(new URL("../../", import.meta.url));
/** Downloads, kept between builds, and the folders tarballs are packed from. */
const cache = join(repository, ".cache", "release");

function run(command: string, args: readonly string[]): void {
  execFileSync(command, args, { cwd: repository, stdio: "inherit" });
}

async function downloadNode(pins: Pins, architecture: Architecture): Promise<string> {
  const file = `node-v${pins.node.version}-linux-${architecture}.tar.gz`;
  const tarball = join(cache, file);
  await downloadPinned(
    `https://nodejs.org/dist/v${pins.node.version}/${file}`,
    tarball,
    pins.node.sha256[architecture],
  );
  return tarball;
}

/**
 * The server's production install for the architecture: pnpm picks the target's optional native
 * packages, such as `@node-rs/argon2-linux-arm64-gnu`, whatever machine builds.
 */
function deployServer(target: string, architecture: Architecture): void {
  run("pnpm", [
    "--filter",
    "@nothomealone/server",
    "deploy",
    "--prod",
    "--os=linux",
    `--cpu=${architecture}`,
    "--libc=glibc",
    target,
  ]);
}

/** Owned by root, in a stable order; pax, as GNU entries would hold the long node_modules paths. */
function pack(folder: string, name: string, tarball: string): void {
  run("tar", [
    "--create",
    "--gzip",
    "--file",
    tarball,
    "--directory",
    folder,
    "--format=pax",
    "--pax-option=exthdr.name=%d/PaxHeaders/%f,delete=atime,delete=ctime",
    "--owner=0",
    "--group=0",
    "--numeric-owner",
    "--sort=name",
    name,
  ]);
}

async function buildTarball(
  pins: Pins,
  release: {
    readonly version: string;
    readonly repository: string | null;
    readonly commit: string;
    readonly branch: string | null;
  },
  architecture: Architecture,
  out: string,
  mapAssets: string,
): Promise<string> {
  const { version } = release;
  const name = releaseName(version, architecture);
  const work = join(cache, "work");
  const stage = join(work, name);
  await rm(stage, { recursive: true, force: true });
  await mkdir(stage, { recursive: true, mode: 0o755 });

  deployServer(join(stage, "server"), architecture);
  await pruneBetterSqlite3(
    await realpath(join(stage, "server", "node_modules", "better-sqlite3")),
    architecture,
    pins,
  );
  await installNode(await downloadNode(pins, architecture), stage, pins, architecture);
  await installFfmpeg(await buildFfmpeg(pins, architecture), stage);
  await installMapAssets(mapAssets, stage);
  await writeReleaseFiles(stage, {
    version,
    architecture,
    repository: release.repository,
    commit: release.commit,
    branch: release.branch,
    deployFolder: join(repository, "deploy"),
    builtHelper: join(repository, "packages", "update-helper", "dist"),
  });
  await checkStageLayout(stage);
  await checkArchitecture(stage, architecture);

  await mkdir(out, { recursive: true });
  const tarball = join(out, `${name}.tar.gz`);
  pack(work, name, tarball);
  await rm(stage, { recursive: true, force: true });
  return tarball;
}

/** Copies ffmpeg's and zlib's source tarballs into the output folder, where they become Release assets. */
async function copyFfmpegSources(pins: Pins, out: string): Promise<void> {
  await mkdir(out, { recursive: true });
  for (const source of await downloadFfmpegSources(pins)) {
    const target = join(out, basename(source));
    await copyFile(source, target);
    await chmod(target, 0o644);
  }
}

async function main(): Promise<number> {
  let args;
  try {
    args = parseBuildArguments(process.argv.slice(2), {
      version: await manifestVersion(join(repository, "package.json"), "package.json"),
      out: "dist/release",
      repository: process.env["GITHUB_REPOSITORY"],
      commit: () =>
        execFileSync("git", ["rev-parse", "HEAD"], { cwd: repository, encoding: "utf8" }).trim(),
    });
  } catch (error) {
    if (!(error instanceof ArgumentsError)) throw error;
    process.stderr.write(`${error.message}\n${BUILD_USAGE}\n`);
    return 2;
  }
  const pins = await loadPins();
  const serverManifest = await readJson(join(repository, "apps/server/package.json"));
  checkBetterSqlite3Version(pins, serverManifest);
  checkBasemapsVersion(pins, serverManifest);

  // Builds the server and the update helper's dist/ too.
  run("pnpm", ["build"]);
  const out = resolve(repository, args.out);
  const mapAssets = await buildMapAssets(pins);
  for (const architecture of args.architectures) {
    const tarball = await buildTarball(pins, args, architecture, out, mapAssets);
    process.stdout.write(`Built ${tarball}\n`);
  }
  await copyFfmpegSources(pins, out);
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
