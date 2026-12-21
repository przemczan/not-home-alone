// Runs the image as an admin would with the release's Compose file: start-up and health, the
// non-root user, the commands, the bundled ffmpeg stripping a video's location and decoding a HEIC
// as the server does (docs/chat/decisions/0008, 0009), a restore refused under the running server,
// and the restore recipe of docs/installation/decisions/0021-restore-in-the-container.md followed
// by a healthy start.
// Needs Docker with Compose and host networking, so `pnpm test` leaves it out; without docker it
// says so and passes. It builds the tarballs only when the release folder lacks them.
//
//   node scripts/release/container-smoke.ts [--release dist/release] [--version X.Y.Z]
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { architectures } from "./architecture.ts";
import { composeTemplate, renderCompose } from "./container.ts";
import { manifestVersion } from "./json.ts";
import {
  checkToolVersion,
  decodeHeicArguments,
  HEIC_DECODED_SIZE,
  locationTags,
  mediaFixtures,
  mediaTools,
  probeArguments,
  streamTypes,
  stripArguments,
  videoSize,
} from "./media-check.ts";
import { freePort } from "./ports.ts";
import { releaseName } from "./stage.ts";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const SERVICE = "nothomealone";
const START_TIMEOUT_MS = 90_000;
const SERVICE_UID = "10001";
/** The image's service user, which the server and so its ffmpeg runs as. */
const SERVICE_USER = "nothomealone";
/** Where the image's ffmpeg is: the tarball's `ffmpeg/bin/`, unpacked to /opt/nothomealone. */
const FFMPEG_BIN = "/opt/nothomealone/ffmpeg/bin";
const mediaFolder = join(repository, "apps", "server", "test-fixtures", "media");

function step(message: string): void {
  process.stdout.write(`\n== ${message}\n`);
}

function hasDocker(): boolean {
  return spawnSync("docker", ["--version"], { stdio: "ignore" }).error === undefined;
}

interface Run {
  readonly status: number | null;
  readonly stdout: string;
}

/**
 * Runs docker, its errors shown as they come, and answers its exit status and output; `input`, when
 * given, is its stdin.
 */
function dockerRun(args: readonly string[], input?: Buffer): Run {
  const run = spawnSync("docker", args, {
    cwd: repository,
    encoding: "utf8",
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "inherit"],
    ...(input === undefined ? {} : { input }),
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.error !== undefined) throw run.error;
  return { status: run.status, stdout: run.stdout };
}

/** Runs docker and fails unless it exits 0. */
function docker(args: readonly string[], input?: Buffer): string {
  const run = dockerRun(args, input);
  if (run.status !== 0) {
    throw new Error(`docker ${args.join(" ")} exited with ${String(run.status)}`);
  }
  return run.stdout;
}

async function hasTarballs(release: string, version: string): Promise<boolean> {
  try {
    for (const architecture of architectures) {
      await access(join(release, `${releaseName(version, architecture)}.tar.gz`));
    }
    return true;
  } catch {
    return false;
  }
}

/** Runs a release script; it reads workspace packages from their sources, as release:assemble does. */
function node(script: string, args: readonly string[]): void {
  execFileSync(process.execPath, ["--conditions=@nothomealone/source", script, ...args], {
    cwd: repository,
    stdio: "inherit",
  });
}

/** The Compose project: its own name, folder and file, so runs never meet. */
class ComposeProject {
  readonly name = `nothomealone-smoke-${randomBytes(4).toString("hex")}`;

  readonly #folder: string;

  constructor(folder: string) {
    this.#folder = folder;
  }

  args(...command: string[]): string[] {
    return [
      "compose",
      "--project-name",
      this.name,
      "--project-directory",
      this.#folder,
      "--file",
      join(this.#folder, "compose.yaml"),
      ...command,
    ];
  }

  run(...command: string[]): string {
    return docker(this.args(...command));
  }

  /** A command in the running container, without a terminal. */
  exec(...command: string[]): string {
    return this.run("exec", "-T", SERVICE, ...command).trim();
  }

  /** A command in the running container as the service user, `input` its stdin when given. */
  execAsService(command: readonly string[], input?: Buffer): string {
    return docker(this.args("exec", "-T", "--user", SERVICE_USER, SERVICE, ...command), input);
  }

  /**
   * Copies a file into the running container's /tmp, as the service user: `docker cp` can't write
   * into the tmpfs of a read-only container, so the file goes through `cat`.
   */
  async copyIn(file: string, target: string): Promise<void> {
    this.execAsService(["sh", "-c", 'cat > "$1"', "sh", target], await readFile(file));
  }

  /** A one-off container from the service, as the restore recipe runs it. */
  oneOff(...command: string[]): Run {
    return dockerRun(this.args("run", "--rm", "-T", SERVICE, ...command));
  }

  exitCode(): string {
    const container = this.run("ps", "--all", "--quiet", SERVICE).trim();
    return docker(["inspect", "--format", "{{.State.ExitCode}}", container]).trim();
  }
}

async function waitForHealth(origin: string): Promise<void> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`${origin}/api/v1/health`)).status === 200) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((wake) => setTimeout(wake, 500));
  }
  throw new Error(`The container didn't answer within ${String(START_TIMEOUT_MS / 1000)} s`);
}

async function checkVersion(origin: string, version: string): Promise<void> {
  const meta: unknown = await (await fetch(`${origin}/api/meta`)).json();
  const release =
    typeof meta === "object" && meta !== null ? Reflect.get(meta, "release") : undefined;
  if (release !== version) {
    throw new Error(`/api/meta answered ${JSON.stringify(meta)}, not the release ${version}`);
  }
}

/** Writes the Compose file, its .env and a secret key into the folder; answers the origin. */
async function prepareProject(folder: string, image: string): Promise<string> {
  const port = await freePort();
  const origin = `http://127.0.0.1:${String(port)}`;
  await writeFile(
    join(folder, "compose.yaml"),
    renderCompose(await readFile(composeTemplate, "utf8"), image),
  );
  await writeFile(join(folder, ".env"), `PUBLIC_ORIGIN=${origin}\nLISTEN_PORT=${String(port)}\n`);
  // An admin gives the key to uid 10001 with mode 0400; this test runs without root, so it lets
  // every user read its throwaway key instead.
  await writeFile(join(folder, "secret.key"), randomBytes(32), { mode: 0o444 });
  return origin;
}

/** Starts the app and runs the commands; answers the name of the snapshot `backup` took. */
async function checkContainer(
  project: ComposeProject,
  origin: string,
  version: string,
): Promise<string> {
  step("Starting the container");
  project.run("up", "--detach");
  await waitForHealth(origin);
  await checkVersion(origin, version);
  process.stdout.write(`Health 200, /api/meta answers ${version}\n`);

  const uid = project.exec("id", "-u");
  if (uid !== SERVICE_UID) throw new Error(`The server runs as uid ${uid}, not ${SERVICE_UID}`);
  const link = project.exec("nothomealone", "setup-link");
  if (!link.startsWith(`${origin}/`)) throw new Error(`setup-link printed "${link}", not a link`);
  const snapshot = project.exec("nothomealone", "backup");
  if (!snapshot.startsWith("/var/lib/nothomealone/")) {
    throw new Error(`backup printed "${snapshot}", not a snapshot's folder`);
  }
  process.stdout.write(`uid ${uid}, setup-link and backup (${snapshot}) work\n`);
  return basename(snapshot);
}

/** Each tool runs as the service user and prints its own banner. */
function checkMediaTools(project: ComposeProject): void {
  for (const tool of mediaTools) {
    checkToolVersion(tool, project.execAsService([`${FFMPEG_BIN}/${tool}`, "-version"]));
  }
  process.stdout.write("ffmpeg -version and ffprobe -version run as the service user\n");
}

function probe(project: ComposeProject, file: string): string {
  return project.execAsService([`${FFMPEG_BIN}/ffprobe`, ...probeArguments(file)]);
}

/** Strips a fixture by 0008's stream copy; its location is gone and its video stays. */
async function checkStrip(project: ComposeProject, muxer: "mov" | "mp4"): Promise<void> {
  const input = `/tmp/smoke-in.${muxer}`;
  const output = `/tmp/smoke-out.${muxer}`;
  await project.copyIn(join(mediaFolder, mediaFixtures[muxer]), input);
  if (locationTags(probe(project, input)).length === 0) {
    throw new Error(`ffprobe finds no location in ${mediaFixtures[muxer]}, so nothing is tested`);
  }
  project.execAsService([`${FFMPEG_BIN}/ffmpeg`, ...stripArguments(input, output, muxer)]);
  const stripped = probe(project, output);
  const left = locationTags(stripped);
  if (left.length > 0) {
    throw new Error(`The stripped ${mediaFixtures[muxer]} still has ${left.join(", ")}`);
  }
  if (!streamTypes(stripped).includes("video")) {
    throw new Error(`The stripped ${mediaFixtures[muxer]} has no video stream`);
  }
}

/** Decodes the HEIC fixture by 0009's arguments into a PNG, turned by its `irot`. */
async function checkHeicDecode(project: ComposeProject): Promise<void> {
  const input = "/tmp/smoke-in.heic";
  const output = "/tmp/smoke-out.png";
  await project.copyIn(join(mediaFolder, mediaFixtures.heic), input);
  project.execAsService([`${FFMPEG_BIN}/ffmpeg`, ...decodeHeicArguments(input, output)]);
  const size = videoSize(probe(project, output));
  if (size !== HEIC_DECODED_SIZE) {
    throw new Error(`The HEIC decoded to ${size ?? "no picture"}, not ${HEIC_DECODED_SIZE}`);
  }
}

async function checkMedia(project: ComposeProject): Promise<void> {
  step("Running the bundled ffmpeg as the server does");
  checkMediaTools(project);
  await checkStrip(project, "mp4");
  await checkStrip(project, "mov");
  process.stdout.write("The MP4's and the MOV's location tags are stripped\n");
  await checkHeicDecode(project);
  process.stdout.write(`The HEIC decodes to a ${HEIC_DECODED_SIZE} PNG\n`);
}

async function checkRestore(
  project: ComposeProject,
  origin: string,
  snapshot: string,
): Promise<void> {
  step("Restoring while the server runs, which the data volume's lock refuses");
  const refused = project.oneOff("nothomealone", "restore", snapshot);
  if (refused.status !== 1) {
    throw new Error(`restore under a running server exited ${String(refused.status)}, not 1`);
  }

  step("Restoring by the recipe: stop, restore in a one-off container, start");
  project.run("stop", SERVICE);
  const restored = project.oneOff("nothomealone", "restore", snapshot);
  if (restored.status !== 0) throw new Error(`restore exited ${String(restored.status)}, not 0`);
  project.run("start", SERVICE);
  await waitForHealth(origin);
  process.stdout.write(
    "The restore was refused under the server, then ran, and the app is healthy\n",
  );

  step("Stopping");
  project.run("stop", SERVICE);
  const code = project.exitCode();
  if (code !== "0") throw new Error(`The server stopped with exit code ${code}, not 0`);
  process.stdout.write("The server stopped on SIGTERM with exit code 0\n");
}

async function main(): Promise<"passed" | "skipped"> {
  const { values } = parseArgs({
    options: {
      release: { type: "string", default: "dist/release" },
      version: { type: "string" },
    },
    allowPositionals: false,
    strict: true,
  });
  if (!hasDocker()) {
    // In CI it is the gate before the image is pushed, so it must never pass untested there.
    if (process.env["CI"] === "true") {
      throw new Error("docker isn't here, and CI must run the container smoke test");
    }
    process.stdout.write("docker isn't here: the container smoke test is skipped\n");
    return "skipped";
  }
  const version =
    values.version ?? (await manifestVersion(join(repository, "package.json"), "package.json"));
  const release = resolve(repository, values.release);
  if (!(await hasTarballs(release, version))) {
    step("Building both tarballs");
    node("scripts/release/build-tarball.ts", [
      ...architectures.flatMap((architecture) => ["--arch", architecture]),
      "--version",
      version,
      "--out",
      release,
    ]);
  }

  const work = await mkdtemp(join(tmpdir(), "nothomealone-container-smoke-"));
  const project = new ComposeProject(work);
  const image = `nothomealone:smoke-${project.name.slice(-8)}`;
  try {
    step(`Building ${image} for this machine`);
    node("scripts/release/container.ts", [
      "build",
      "--release",
      release,
      "--version",
      version,
      "--load",
      image,
    ]);
    const origin = await prepareProject(work, image);
    const snapshot = await checkContainer(project, origin, version);
    await checkMedia(project);
    await checkRestore(project, origin, snapshot);
  } catch (error) {
    process.stdout.write(dockerRun(project.args("logs", "--no-color")).stdout);
    throw error;
  } finally {
    dockerRun(project.args("down", "--volumes", "--remove-orphans"));
    dockerRun(["image", "rm", "--force", image]);
    await rm(work, { recursive: true, force: true });
  }
  return "passed";
}

try {
  if ((await main()) === "passed") process.stdout.write("\nThe container smoke test passed\n");
} catch (error) {
  process.stderr.write(`\n${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
