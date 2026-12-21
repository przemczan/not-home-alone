// Builds both release tarballs and checks them as a machine would get them: the listing, the
// architecture of every binary, and the tarball of this machine's architecture running with its
// own Node under an empty environment, and its own ffmpeg and ffprobe. Needs the network, so
// `pnpm test` leaves it out.
//
//   node scripts/release/smoke.ts
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  architectures,
  checkArchitecture,
  isArchitecture,
  type Architecture,
} from "./architecture.ts";
import { manifestVersion } from "./json.ts";
import { checkToolVersion, mediaTools, permissions } from "./media-check.ts";
import { freePort } from "./ports.ts";
import { ffmpegFiles, releaseName, requiredEntries } from "./stage.ts";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const unitsFolder = join(repository, "deploy", "systemd");
/** Each unit the release ships and the highest exposure the installer accepts for it. */
const unitExposureLimits = [
  { unit: "nothomealone.service", limit: 2.0 },
  { unit: "nothomealone-update.service", limit: 1.5 },
  { unit: "nothomealone-update-apply.service", limit: 3.0 },
  { unit: "nothomealone-update-git-check.service", limit: 2.0 },
  { unit: "nothomealone-update-build.service", limit: 2.0 },
  { unit: "nothomealone-update-switch.service", limit: 2.0 },
] as const;
const START_TIMEOUT_MS = 30_000;

function step(message: string): void {
  process.stdout.write(`\n== ${message}\n`);
}

function output(command: string, args: readonly string[]): string {
  return execFileSync(command, args, {
    cwd: repository,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Each of ffmpeg's files is listed with the mode the stage gives it. */
function checkFfmpegModes(tarball: string, top: string, lines: readonly string[]): void {
  for (const { path, mode } of ffmpegFiles) {
    const entry = `${top}/ffmpeg/${path}`;
    const line = lines.find((listed) => listed.endsWith(` ${entry}`));
    const listedMode = line?.split(/\s+/)[0]?.slice(1);
    if (listedMode !== permissions(mode)) {
      throw new Error(
        `${tarball} lists ${entry} as ${listedMode ?? "absent"}, not ${permissions(mode)}`,
      );
    }
  }
}

/** One top folder holding every required entry, ffmpeg's with their modes, all owned by 0:0. */
function checkListing(tarball: string, top: string): void {
  const list = (...options: string[]): string[] =>
    output("tar", ["--list", ...options, "--gzip", "--file", tarball])
      .split("\n")
      .filter((line) => line !== "");
  const paths = list().map((path) => path.replace(/\/$/, ""));
  const lines = list("--verbose", "--numeric-owner");
  const strangers = paths.filter((path) => path !== top && !path.startsWith(`${top}/`));
  if (strangers.length > 0)
    throw new Error(`${tarball} holds entries outside ${top}/: ${strangers.join(", ")}`);
  const notRoot = lines.filter((line) => line.split(/\s+/)[1] !== "0/0");
  if (notRoot.length > 0)
    throw new Error(`${tarball} holds entries not owned by 0:0:\n${notRoot.join("\n")}`);
  const listed = new Set(paths);
  const missing = requiredEntries.filter((entry) => !listed.has(`${top}/${entry}`));
  if (missing.length > 0) throw new Error(`${tarball} lacks ${missing.join(", ")}`);
  checkFfmpegModes(tarball, top, lines);
}

/** The release's own ffmpeg and ffprobe run under an empty environment and print their banners. */
function checkFfmpeg(release: string): void {
  for (const tool of mediaTools) {
    checkToolVersion(tool, output("env", ["-i", join(release, "ffmpeg", "bin", tool), "-version"]));
  }
  process.stdout.write("ffmpeg -version and ffprobe -version run\n");
}

/** Whether the server has ended, by an exit code or by a signal. */
function hasEnded(server: ChildProcess): boolean {
  return server.exitCode !== null || server.signalCode !== null;
}

async function waitForHealth(origin: string, server: ChildProcess): Promise<void> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (hasEnded(server)) {
      throw new Error(`The server ended with ${String(server.exitCode ?? server.signalCode)}`);
    }
    try {
      const response = await fetch(`${origin}/api/v1/health`);
      if (response.status === 200) return;
      throw new Error(`The health endpoint answered ${String(response.status)}`);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("The health endpoint")) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error(`The server didn't answer within ${String(START_TIMEOUT_MS / 1000)} s`);
}

/** `/api/meta` answers the release's own version, and the committed OpenAPI file is served as is. */
async function checkApiDescription(origin: string, release: string): Promise<void> {
  const version = (await readFile(join(release, "VERSION"), "utf8")).trim();
  const meta: unknown = await (await fetch(`${origin}/api/meta`)).json();
  if (
    typeof meta !== "object" ||
    meta === null ||
    !("release" in meta) ||
    meta.release !== version
  ) {
    throw new Error(`/api/meta answered ${JSON.stringify(meta)}, not the release ${version}`);
  }
  const served = await (await fetch(`${origin}/api/v1/openapi.json`)).text();
  const committed = await readFile(
    join(repository, "packages", "contracts", "openapi.json"),
    "utf8",
  );
  if (served !== committed) {
    throw new Error(
      "/api/v1/openapi.json didn't answer the committed packages/contracts/openapi.json",
    );
  }
}

async function stop(server: ChildProcess): Promise<number | null> {
  if (hasEnded(server)) return server.exitCode;
  const exited = new Promise<number | null>((resolve) =>
    server.once("exit", (code) => resolve(code)),
  );
  server.kill("SIGTERM");
  return exited;
}

/** Runs the release as the unit does, with nothing from this machine's environment. */
async function runRelease(release: string, work: string): Promise<void> {
  const dataDir = join(work, "data");
  await mkdir(dataDir, { mode: 0o700 });
  const port = await freePort();
  const origin = `http://127.0.0.1:${String(port)}`;
  const server = spawn(
    "env",
    [
      "-i",
      "NODE_ENV=production",
      `DATA_DIR=${dataDir}`,
      "LISTEN_HOST=127.0.0.1",
      `LISTEN_PORT=${String(port)}`,
      `PUBLIC_ORIGIN=${origin}`,
      join(release, "node", "bin", "node"),
      "--disable-proto=delete",
      "dist/main.js",
    ],
    { cwd: join(release, "server"), stdio: ["ignore", "inherit", "inherit"] },
  );
  try {
    await waitForHealth(origin, server);
    const page = await fetch(`${origin}/`);
    const html = await page.text();
    if (page.status !== 200 || !html.includes("<!doctype html>")) {
      throw new Error(`/ answered ${String(page.status)} without the web app's index.html`);
    }
    await checkApiDescription(origin, release);
    const database = join(dataDir, "db", "nothomealone.sqlite");
    if (!existsSync(database)) throw new Error(`The database ${database} wasn't created`);
    process.stdout.write(
      `Health 200, /api/meta answers the release, the OpenAPI file is served, / serves the web app, ${database} exists\n`,
    );
  } finally {
    const code = await stop(server);
    if (code !== 0) process.exitCode = 1;
    process.stdout.write(`The server stopped on SIGTERM with exit code ${String(code)}\n`);
  }
}

function hasSystemdAnalyze(): boolean {
  try {
    output("systemd-analyze", ["--version"]);
    return true;
  } catch {
    return false;
  }
}

async function checkUnits(release: string, work: string): Promise<void> {
  if (!hasSystemdAnalyze()) {
    process.stdout.write(
      "systemd-analyze isn't here: skipping the units' verify and security checks\n",
    );
    return;
  }
  // verify checks that ExecStart's Node exists, so the copies point at the unpacked release; they
  // are verified together, as the verify unit's OnSuccess= names the apply unit.
  const units = join(work, "units");
  await mkdir(units);
  for (const { unit } of unitExposureLimits) {
    await writeFile(
      join(units, unit),
      (await readFile(join(unitsFolder, unit), "utf8")).replaceAll(
        "/opt/nothomealone/current",
        release,
      ),
    );
  }
  output("systemd-analyze", ["verify", ...unitExposureLimits.map(({ unit }) => join(units, unit))]);
  process.stdout.write("systemd-analyze verify passed\n");

  for (const { unit, limit } of unitExposureLimits) {
    const report = output("systemd-analyze", [
      "security",
      "--offline=yes",
      join(unitsFolder, unit),
    ]);
    const exposure = /Overall exposure level for \S+: ([\d.]+)/.exec(report)?.[1];
    if (exposure === undefined)
      throw new Error(`systemd-analyze security gave no exposure level for ${unit}:\n${report}`);
    if (Number(exposure) > limit) {
      throw new Error(`${unit}'s exposure level is ${exposure}, above ${String(limit)}`);
    }
    process.stdout.write(`systemd-analyze security: ${unit} exposure ${exposure}\n`);
  }
}

async function main(): Promise<void> {
  const version = await manifestVersion(join(repository, "package.json"), "package.json");
  const out = join(repository, "dist", "release");
  step("Building both tarballs");
  execFileSync(
    process.execPath,
    [
      "--conditions=@nothomealone/source",
      "scripts/release/build-tarball.ts",
      ...architectures.flatMap((architecture) => ["--arch", architecture]),
      "--out",
      out,
    ],
    { cwd: repository, stdio: "inherit" },
  );

  const work = await mkdtemp(join(tmpdir(), "nothomealone-smoke-"));
  try {
    const unpacked = new Map<Architecture, string>();
    for (const architecture of architectures) {
      const name = releaseName(version, architecture);
      const tarball = join(out, `${name}.tar.gz`);
      step(`Checking ${name}.tar.gz`);
      checkListing(tarball, name);
      output("tar", ["--extract", "--gzip", "--file", tarball, "--directory", work]);
      await checkArchitecture(join(work, name), architecture);
      unpacked.set(architecture, join(work, name));
      process.stdout.write(`Listing and architecture (${architecture}) checked\n`);
    }

    const here = process.arch;
    const release = isArchitecture(here) ? unpacked.get(here) : undefined;
    if (release === undefined) throw new Error(`No release runs on ${here}`);
    step(`Running the ${here} release with its own Node`);
    await runRelease(release, work);

    step(`Running the ${here} release's own ffmpeg`);
    checkFfmpeg(release);

    step("Checking the systemd units");
    await checkUnits(release, work);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

try {
  await main();
  if (process.exitCode === undefined) process.stdout.write("\nThe release smoke test passed\n");
} catch (error) {
  process.stderr.write(`\n${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
