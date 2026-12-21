import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BUILD_UNIT,
  GIT_CHECK_UNIT,
  helperPaths,
  VERIFY_UNIT,
  type HelperPaths,
} from "@nothomealone/update-helper";
import type { Fetch } from "../platform/updates/release-download.ts";
import { readRunningRelease, type RunningRelease } from "../platform/updates/release-root.ts";
import type { Systemctl } from "../platform/updates/systemctl.ts";
import {
  makeSigningKey,
  writePinnedKeys,
  type ReleaseFiles,
  type TestSigningKey,
} from "./signed-release.ts";

export interface MachineOptions {
  /** The running release's version. */
  readonly version: string;
  readonly architecture: "x64" | "arm64";
  /** `REPOSITORY`'s line; null leaves the file out. */
  readonly repository?: string | null;
  /** `COMMIT`'s line, {@link MACHINE_COMMIT} by default; null leaves the file out. */
  readonly commit?: string | null;
  /** `BRANCH`'s line, as a development build has; none by default. */
  readonly branch?: string;
  /** False leaves the helper and systemd out, as on a machine the script didn't install. */
  readonly scriptInstall?: boolean;
  /** config.env names git mode, so a development build is a script install too. */
  readonly gitMode?: boolean;
}

/** The commit a test machine's release was built from, unless the test names another. */
export const MACHINE_COMMIT = "0123456789abcdef0123456789abcdef01234567";

/** A machine rooted in a temporary folder, with a release installed by the script. */
export interface TestMachine {
  readonly root: string;
  readonly paths: HelperPaths;
  readonly release: RunningRelease;
  /** The key the running release pins. */
  readonly key: TestSigningKey;
  /** Removes the machine's folder. */
  remove(): Promise<void>;
}

export async function scriptInstallMachine(options: MachineOptions): Promise<TestMachine> {
  const root = await mkdtemp(join(tmpdir(), "nothomealone-machine-"));
  const paths = helperPaths(root);
  const releaseRoot = join(paths.installFolder, options.version);
  const key = makeSigningKey();
  await writePinnedKeys(join(releaseRoot, "release-signing-keys"), [key]);
  await writeFile(join(releaseRoot, "ARCH"), `${options.architecture}\n`);
  if (options.repository !== null) {
    const repository = options.repository ?? "family-apps/nothomealone";
    await writeFile(join(releaseRoot, "REPOSITORY"), `${repository}\n`);
  }
  if (options.commit !== null) {
    await writeFile(join(releaseRoot, "COMMIT"), `${options.commit ?? MACHINE_COMMIT}\n`);
  }
  if (options.branch !== undefined) {
    await writeFile(join(releaseRoot, "BRANCH"), `${options.branch}\n`);
  }
  if (options.scriptInstall !== false) {
    await mkdir(join(root, "usr/lib/nothomealone/helper"), { recursive: true });
    await writeFile(join(root, "usr/lib/nothomealone/helper/main.js"), "");
    await mkdir(join(root, "run/systemd/system"), { recursive: true });
  }
  await mkdir(paths.stateFolder, { recursive: true });
  await mkdir(paths.buildOutFolder, { recursive: true });
  await mkdir(join(root, "etc/nothomealone"), { recursive: true });
  return {
    root,
    paths,
    release: readRunningRelease({
      releaseRoot,
      release: options.version,
      filesystemRoot: root,
      gitMode: options.gitMode === true,
    }),
    key,
    remove: () => rm(root, { recursive: true, force: true }),
  };
}

/** A release page that serves `files` by their names, and 404 for any other. */
export function servingRelease(files: ReleaseFiles): Fetch {
  return async (input) => {
    const body = files.get(new URL(urlOf(input)).pathname.split("/").at(-1) ?? "");
    return body === undefined ? new Response(null, { status: 404 }) : new Response(body);
  };
}

/** The address a fetch was called with, whichever form it came in. */
export function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

/** systemctl as the helper's units answer it: every call kept, `is-active` as the test sets. */
export class FakeSystemctl {
  readonly calls: string[][] = [];
  /** What `is-active` prints for the two helper units. */
  unitStates = "inactive\ninactive\n";
  /** What `is-active` prints for git mode's check or build unit. */
  gitUnitState = "inactive";
  startExitCode = 0;
  /** Runs as a unit is started, before the start answers, as the unit itself would. */
  readonly onStart = new Map<string, () => void | Promise<void>>();
  readonly #started = new Map<string, () => void>();

  readonly run: Systemctl = async (args) => {
    this.calls.push([...args]);
    if (args[0] === "is-active") {
      const gitUnit = args.includes(GIT_CHECK_UNIT) || args.includes(BUILD_UNIT);
      const stdout = gitUnit ? `${this.gitUnitState}\n` : this.unitStates;
      const anyActive = stdout.split("\n").includes("active");
      return { exitCode: anyActive ? 0 : 3, stdout };
    }
    const unit = args.at(-1) ?? "";
    await this.onStart.get(unit)?.();
    this.#started.get(unit)?.();
    return { exitCode: this.startExitCode, stdout: "" };
  };

  /** Resolves once the unit, the helper's verify unit by default, is started. */
  async started(unit: string = VERIFY_UNIT): Promise<void> {
    return new Promise((resolve) => {
      this.#started.set(unit, resolve);
    });
  }
}
