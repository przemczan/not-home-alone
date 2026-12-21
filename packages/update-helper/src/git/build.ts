// `main.js build`, run by nothomealone-update-build.service as the build user
// (docs/installation/git-mode.md): builds a release tarball of the commit head.json names, which
// verify then checks and installs as it does a downloaded release.
//
// The app starts the unit but gives it nothing: it builds only head.json's commit, the head of the
// selected branch as the git check found it. The branch's code runs here, and only here: as the
// unprivileged build user, in a clean checkout, with the Node its own pins name, checked against
// their sha256. ffmpeg isn't built (that needs docker): the installed release's is reused.
//
// build-status.json says how far it got; built.json, written last, says the tarball is whole.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFile,
  chmod,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { isMissing, removeDurably, writeDurably } from "../durable-file.ts";
import {
  RELEASE_ARCHITECTURE_FILE,
  RELEASE_FFMPEG_RECIPE_FILE,
  releaseFileNames,
} from "../paths.ts";
import { sha256OfFile } from "../release/check.ts";
import { gitModeOf, RECORD_MODE, selectedBranchOf, type GitModeDependencies } from "./check.ts";
import { ffmpegRecipeHash } from "./ffmpeg-recipe.ts";
import {
  formatBuildStatus,
  formatBuilt,
  MAX_LOG_TAIL,
  parseHead,
  type BuildPhase,
  type BuildStatus,
} from "./records.ts";

/** Runs argv (the program first) in `cwd` with exactly `env`, each output line to `output`. */
export type BuildRunner = (
  argv: readonly string[],
  options: { readonly cwd: string; readonly env: Readonly<Record<string, string>> },
  output: (text: string) => void,
) => Promise<number>;

/** Downloads `url` to `file`, refusing bytes whose sha256 isn't `sha256`. */
export type Download = (url: string, file: string, sha256: string) => Promise<void>;

export interface BuildDependencies extends GitModeDependencies {
  readonly run: BuildRunner;
  readonly download: Download;
}

const ARCHITECTURES = ["x64", "arm64"] as const;
type Architecture = (typeof ARCHITECTURES)[number];

const NODE_VERSION = /^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/;
const SHA256 = /^[0-9a-f]{64}$/;
/** The folder a release ships ffmpeg in (scripts/release/stage.ts installFfmpeg). */
const RELEASE_FFMPEG_FOLDER = "ffmpeg";
const PINS_FILE = "scripts/release/pins.json";
const BUILD_LOG = "build.log";
const OUT_FOLDER_MODE = 0o750;
/** A status write per this many milliseconds at most while a command prints. */
const STATUS_INTERVAL_MS = 5000;
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
const RECIPE_WARNING =
  "The branch's ffmpeg recipe or pins differ from the installed release's; the build reuses the installed ffmpeg.";

class BuildError extends Error {
  override readonly name = "BuildError";
}

/** The real runner: no stdin, stdout and stderr both to `output`. */
export const systemBuildRunner: BuildRunner = (argv, options, output) =>
  new Promise((resolve) => {
    const [program, ...args] = argv;
    if (program === undefined) throw new Error("A command needs a program");
    const child = spawn(program, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.setEncoding("utf8").on("data", output);
    child.stderr.setEncoding("utf8").on("data", output);
    child.on("error", (error) => {
      output(`${program} could not run: ${error.message}\n`);
      resolve(127);
    });
    child.on("close", (code) => {
      resolve(code ?? 1);
    });
  });

/** As scripts/release/download.ts downloadPinned: a copy with the pinned hash is used as it is. */
export const systemDownload: Download = async (url, file, sha256) => {
  try {
    if ((await sha256OfFile(file)) === sha256) return;
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) {
    throw new BuildError(`Could not download ${url}: ${String(response.status)}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== sha256) {
    throw new BuildError(`${url} has SHA-256 ${actual}, but ${sha256} is pinned: refusing it.`);
  }
  await writeFile(`${file}.partial`, bytes);
  await rename(`${file}.partial`, file);
};

/** The build's log: the whole of it in build.log, its tail and phase in build-status.json. */
class BuildLog {
  private tail = "";
  private phase: BuildPhase = "checking-out";
  private readonly warnings: string[] = [];
  private lastWrite = 0;
  private writing: Promise<void> = Promise.resolve();

  private readonly dependencies: BuildDependencies;
  private readonly commit: string;
  private readonly version: string;

  constructor(dependencies: BuildDependencies, commit: string, version: string) {
    this.dependencies = dependencies;
    this.commit = commit;
    this.version = version;
  }

  private get file(): string {
    return join(this.dependencies.paths.buildFolder, BUILD_LOG);
  }

  async start(): Promise<void> {
    await writeFile(this.file, "", { mode: RECORD_MODE });
    await this.enter("checking-out");
  }

  /** Command output: to build.log and the tail, the status now and then. */
  output(text: string): void {
    this.tail = (this.tail + text).slice(-MAX_LOG_TAIL);
    this.writing = this.writing.then(() => appendFile(this.file, text));
    const now = this.dependencies.now().getTime();
    if (now - this.lastWrite >= STATUS_INTERVAL_MS) {
      this.lastWrite = now;
      this.writing = this.writing.then(() => this.writeStatus());
    }
  }

  /** A line of the build's own, to the unit's journal too. */
  line(text: string): void {
    this.dependencies.log(text);
    this.output(`${text}\n`);
  }

  warn(text: string): void {
    this.warnings.push(text);
    this.line(`Warning: ${text}`);
  }

  async enter(phase: BuildPhase): Promise<void> {
    this.phase = phase;
    this.writing = this.writing.then(() => this.writeStatus());
    await this.writing;
  }

  private async writeStatus(): Promise<void> {
    const status: BuildStatus = {
      commit: this.commit,
      version: this.version,
      phase: this.phase,
      logTail: this.tail,
      warnings: this.warnings,
      updatedAt: this.dependencies.now().toISOString(),
    };
    await writeDurably(
      this.dependencies.paths.buildStatusFile,
      formatBuildStatus(status),
      RECORD_MODE,
    );
  }
}

/** Runs a command of the build; throws when it fails. */
async function runStep(
  dependencies: BuildDependencies,
  log: BuildLog,
  argv: readonly string[],
  options: { readonly cwd: string; readonly env: Readonly<Record<string, string>> },
): Promise<void> {
  log.line(`$ ${argv.join(" ")}`);
  const exitCode = await dependencies.run(argv, options, (text) => {
    log.output(text);
  });
  if (exitCode !== 0) throw new BuildError(`${argv[0] ?? ""} exited with ${String(exitCode)}`);
}

/** A clean checkout of exactly `commit`, with no hooks and no submodules. */
async function checkOut(dependencies: BuildDependencies, commit: string): Promise<void> {
  const { git, paths } = dependencies;
  await rm(paths.buildWorktree, { recursive: true, force: true });
  await git(["-C", paths.buildRepository, "worktree", "prune"]);
  await git([
    "-C",
    paths.buildRepository,
    "-c",
    "submodule.recurse=false",
    "worktree",
    "add",
    "--force",
    "--detach",
    paths.buildWorktree,
    commit,
  ]);
  const checkedOut = (await git(["-C", paths.buildWorktree, "rev-parse", "HEAD"])).trim();
  if (checkedOut !== commit) {
    throw new BuildError(`The checkout is at ${checkedOut}, not ${commit}`);
  }
}

/** The running release's architecture, which the build is for. */
async function architectureOf(dependencies: BuildDependencies): Promise<Architecture> {
  const text = await readFile(
    join(dependencies.paths.currentRelease, RELEASE_ARCHITECTURE_FILE),
    "utf8",
  );
  const architecture = ARCHITECTURES.find((name) => name === text.trim());
  if (architecture === undefined) throw new BuildError("The running release's ARCH is not known");
  return architecture;
}

/** `value`'s own field `name`, or undefined when `value` is not an object or has none. */
function field(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null
    ? Object.getOwnPropertyDescriptor(value, name)?.value
    : undefined;
}

/** The Node the checkout pins for `architecture`: its version and its tarball's sha256. */
async function nodePin(
  worktree: string,
  architecture: Architecture,
): Promise<{ readonly version: string; readonly sha256: string }> {
  const pins: unknown = JSON.parse(await readFile(join(worktree, PINS_FILE), "utf8"));
  const node = field(pins, "node");
  const version = field(node, "version");
  const sha256 = field(field(node, "sha256"), architecture);
  if (typeof version !== "string" || !NODE_VERSION.test(version)) {
    throw new BuildError(`${PINS_FILE}'s node.version is not X.Y.Z`);
  }
  if (typeof sha256 !== "string" || !SHA256.test(sha256)) {
    throw new BuildError(`${PINS_FILE}'s node.sha256.${architecture} is not a sha256`);
  }
  return { version, sha256 };
}

/** Downloads and unpacks the pinned Node; answers its folder. */
async function installNode(
  dependencies: BuildDependencies,
  log: BuildLog,
  architecture: Architecture,
): Promise<string> {
  const { paths } = dependencies;
  const pin = await nodePin(paths.buildWorktree, architecture);
  const name = `node-v${pin.version}-linux-${architecture}`;
  const cache = join(paths.buildFolder, "cache");
  await mkdir(cache, { recursive: true });
  // Kept by its hash, so a branch that pins another Node never takes a copy of this one.
  const tarball = join(cache, `${pin.sha256}.tar.gz`);
  log.line(`Downloading Node ${pin.version}.`);
  await dependencies.download(
    `https://nodejs.org/dist/v${pin.version}/${name}.tar.gz`,
    tarball,
    pin.sha256,
  );
  const folder = join(paths.buildFolder, `node-${pin.version}`);
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  await runStep(
    dependencies,
    log,
    ["tar", "-xzf", tarball, "-C", folder, "--strip-components=1", "--no-same-owner"],
    { cwd: paths.buildFolder, env: { PATH: "/usr/bin:/bin" } },
  );
  return folder;
}

/** What every command of the branch runs with: nothing of the unit's own but NODE_OPTIONS. */
function buildEnvironment(dependencies: BuildDependencies, node: string): Record<string, string> {
  const { buildFolder } = dependencies.paths;
  const environment: Record<string, string> = {
    PATH: `${join(node, "bin")}:${join(buildFolder, "bin")}:/usr/bin:/bin`,
    HOME: buildFolder,
    LANG: "C.UTF-8",
    CI: "true",
    COREPACK_HOME: join(buildFolder, "corepack"),
    COREPACK_ENABLE_DOWNLOAD_PROMPT: "0",
    npm_config_store_dir: join(buildFolder, "pnpm-store"),
  };
  const nodeOptions = dependencies.env("NODE_OPTIONS");
  if (nodeOptions !== undefined) environment["NODE_OPTIONS"] = nodeOptions;
  return environment;
}

/** Warns when the branch would build ffmpeg otherwise than the installed release did. */
async function checkFfmpegRecipe(dependencies: BuildDependencies, log: BuildLog): Promise<void> {
  const { paths } = dependencies;
  const branch = await ffmpegRecipeHash(paths.buildWorktree);
  let installed: string | null = null;
  try {
    installed = (
      await readFile(join(paths.currentRelease, RELEASE_FFMPEG_RECIPE_FILE), "utf8")
    ).trim();
  } catch (error) {
    if (!isMissing(error)) throw error;
    log.line("The installed release has no FFMPEG_RECIPE, so its ffmpeg recipe is not known.");
  }
  if (installed !== branch) log.warn(RECIPE_WARNING);
}

/** Empties the output folder, keeping it, the build user's and closed to others. */
async function clearOutFolder(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true, mode: OUT_FOLDER_MODE });
  await chmod(folder, OUT_FOLDER_MODE);
  for (const entry of await readdir(folder)) {
    await rm(join(folder, entry), { recursive: true, force: true });
  }
}

/** Keeps only the expected tarball in the output folder; answers its sha256. */
async function keepTarball(folder: string, tarball: string): Promise<string> {
  const entries = await readdir(folder);
  if (!entries.includes(tarball)) throw new BuildError(`The build made no ${tarball}`);
  for (const entry of entries) {
    if (entry !== tarball) await rm(join(folder, entry), { recursive: true, force: true });
  }
  await chmod(join(folder, tarball), RECORD_MODE);
  return sha256OfFile(join(folder, tarball));
}

/** Builds head.json's commit into the output folder and writes built.json; answers the exit code. */
export async function build(dependencies: BuildDependencies): Promise<number> {
  const { log, paths } = dependencies;
  const mode = await gitModeOf(dependencies);
  if (mode === null) return 1;
  const selected = await selectedBranchOf(dependencies, mode);
  if (selected === null) return 1;
  const builtFile = join(paths.buildOutFolder, paths.builtFileName);
  // A built.json from before stands for no build of the head now.
  await removeDurably(builtFile);

  let head;
  try {
    head = parseHead(await readFile(paths.headFile, "utf8"));
  } catch (error) {
    log(
      `Refusing: no head.json to build: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 1;
  }
  if (head.commit === null || head.version === null) {
    log("Refusing: the last git check found no commit to build.");
    return 1;
  }
  if (head.branch !== selected) {
    log("Refusing: head.json is of another branch than the selected one; check again first.");
    return 1;
  }
  const { commit, version, branch } = head;

  const buildLog = new BuildLog(dependencies, commit, version);
  try {
    await buildLog.start();
    buildLog.line(`Building ${branch} at ${commit} as ${version}.`);
    await checkOut(dependencies, commit);

    await buildLog.enter("downloading-node");
    const architecture = await architectureOf(dependencies);
    const node = await installNode(dependencies, buildLog, architecture);
    const environment = buildEnvironment(dependencies, node);
    const inWorktree = { cwd: paths.buildWorktree, env: environment };

    await buildLog.enter("installing");
    await mkdir(join(paths.buildFolder, "bin"), { recursive: true });
    await runStep(
      dependencies,
      buildLog,
      ["corepack", "enable", "--install-directory", join(paths.buildFolder, "bin"), "pnpm"],
      inWorktree,
    );
    await runStep(dependencies, buildLog, ["pnpm", "install", "--frozen-lockfile"], inWorktree);

    await buildLog.enter("building");
    await checkFfmpegRecipe(dependencies, buildLog);
    await clearOutFolder(paths.buildOutFolder);
    await runStep(
      dependencies,
      buildLog,
      [
        join(node, "bin", "node"),
        // The script imports the helper by package name; this condition resolves it to the
        // source, so the checkout's own helper is used unbuilt.
        "--conditions=@nothomealone/source",
        "scripts/release/build-tarball.ts",
        "--arch",
        architecture,
        "--version",
        version,
        "--commit",
        commit,
        "--branch",
        branch,
        "--ffmpeg-from",
        join(paths.currentRelease, RELEASE_FFMPEG_FOLDER),
        "--out",
        paths.buildOutFolder,
      ],
      inWorktree,
    );
    const tarball = releaseFileNames(version, architecture).tarball;
    const sha256 = await keepTarball(paths.buildOutFolder, tarball);
    await writeDurably(
      builtFile,
      formatBuilt({ commit, branch, version, tarball, sha256 }),
      RECORD_MODE,
    );
    buildLog.line(`Built ${tarball}.`);
    await buildLog.enter("built");
    return 0;
  } catch (error) {
    buildLog.line(`The build failed: ${error instanceof Error ? error.message : String(error)}`);
    await removeDurably(builtFile);
    await buildLog.enter("failed");
    return 1;
  }
}
