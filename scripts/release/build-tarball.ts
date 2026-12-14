// Builds nothomealone-<version>-linux-<arch>.tar.gz for each architecture asked, on any x64 or
// arm64 Linux machine, with no emulation: Node and better-sqlite3 come prebuilt and pinned, and pnpm
// installs the other native packages for the target (docs/installation/decisions/0003-bundled-node.md).
//
//   node scripts/release/build-tarball.ts --arch x64|arm64 [--arch …] [--version X.Y.Z] [--out dist/release]
//     [--repository owner/name]   (GITHUB_REPOSITORY's by default; none for a local build)
import { execFileSync } from "node:child_process";
import { mkdir, realpath, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkArchitecture, type Architecture } from "./architecture.ts";
import { ArgumentsError, BUILD_USAGE, parseBuildArguments } from "./arguments.ts";
import { downloadPinned } from "./download.ts";
import { manifestVersion, readJson } from "./json.ts";
import { checkBetterSqlite3Version, loadPins, type Pins } from "./pins.ts";
import {
  checkStageLayout,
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
  release: { readonly version: string; readonly repository: string | null },
  architecture: Architecture,
  out: string,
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
  await writeReleaseFiles(stage, {
    version,
    architecture,
    repository: release.repository,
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

async function main(): Promise<number> {
  let args;
  try {
    args = parseBuildArguments(process.argv.slice(2), {
      version: await manifestVersion(join(repository, "package.json"), "package.json"),
      out: "dist/release",
      repository: process.env["GITHUB_REPOSITORY"],
    });
  } catch (error) {
    if (!(error instanceof ArgumentsError)) throw error;
    process.stderr.write(`${error.message}\n${BUILD_USAGE}\n`);
    return 2;
  }
  const pins = await loadPins();
  checkBetterSqlite3Version(pins, await readJson(join(repository, "apps/server/package.json")));

  // Builds the server and the update helper's dist/ too.
  run("pnpm", ["build"]);
  for (const architecture of args.architectures) {
    const tarball = await buildTarball(pins, args, architecture, resolve(repository, args.out));
    process.stdout.write(`Built ${tarball}\n`);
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
