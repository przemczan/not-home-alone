// Builds both release tarballs and checks them as a machine would get them: the listing, the
// architecture of every binary, and the tarball of this machine's architecture running with its
// own Node under an empty environment. Needs the network, so `pnpm test` leaves it out.
//
//   node scripts/release/smoke.ts
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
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
import { releaseName, requiredEntries } from "./stage.ts";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const unit = join(repository, "deploy", "systemd", "nothomealone.service");
const MAX_EXPOSURE = 2.0;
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

/** One top folder holding every required entry, every entry owned by 0:0. */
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
}

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const address = probe.address();
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  if (address === null || typeof address === "string") throw new Error("No free port was given");
  return address.port;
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

async function checkUnit(release: string, work: string): Promise<void> {
  if (!hasSystemdAnalyze()) {
    process.stdout.write(
      "systemd-analyze isn't here: skipping the unit's verify and security checks\n",
    );
    return;
  }
  // verify checks that ExecStart's Node exists, so the copy points at the unpacked release.
  const copy = join(work, "nothomealone.service");
  await writeFile(
    copy,
    (await readFile(unit, "utf8")).replaceAll("/opt/nothomealone/current", release),
  );
  output("systemd-analyze", ["verify", copy]);
  process.stdout.write("systemd-analyze verify passed\n");

  const report = output("systemd-analyze", ["security", "--offline=yes", unit]);
  const exposure = /Overall exposure level for \S+: ([\d.]+)/.exec(report)?.[1];
  if (exposure === undefined)
    throw new Error(`systemd-analyze security gave no exposure level:\n${report}`);
  if (Number(exposure) > MAX_EXPOSURE) {
    throw new Error(`The unit's exposure level is ${exposure}, above ${String(MAX_EXPOSURE)}`);
  }
  process.stdout.write(`systemd-analyze security: exposure ${exposure}\n`);
}

async function main(): Promise<void> {
  const version = await manifestVersion(join(repository, "package.json"), "package.json");
  const out = join(repository, "dist", "release");
  step("Building both tarballs");
  execFileSync(
    process.execPath,
    [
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

    step("Checking the systemd unit");
    await checkUnit(release, work);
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
