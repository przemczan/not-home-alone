// The helper's verify step (docs/installation/updates-and-backups.md#the-helper-service), run by
// nothomealone-update.service as root with CAP_DAC_READ_SEARCH alone and no network. It reads the
// app's request and downloads through pinned copies, checks the release with the keys the running
// release pins, unpacks it into its own work folder and records it in staged.json and the journal.
// On a test instance in git mode (docs/installation/git-mode.md), which only the root-owned
// config.env can say, it installs the build user's unsigned build of the selected branch instead,
// by the same pinned reads and stricter checks of what the build is.
// Exit 0 only then, as systemd starts the apply step on success; any refusal writes a failed status.
import { access, readFile, realpath, rm, stat, statfs } from "node:fs/promises";
import { basename, join } from "node:path";
import { isCommit, MAX_RECORD_BYTES, parseBuilt, type Built } from "./git/records.ts";
import { MAX_SELECTED_BRANCH_BYTES, parseSelectedBranch } from "./git/selected-branch.ts";
import { readJournal, writeJournal, writeStaged, type Staged } from "./journal.ts";
import {
  RELEASE_ARCHITECTURE_FILE,
  RELEASE_BRANCH_FILE,
  RELEASE_COMMIT_FILE,
  RELEASE_FILE_CAPS,
  RELEASE_INSTALLER,
  RELEASE_KEYS_FOLDER,
  RELEASE_VERSION_FILE,
  releaseFileNames,
  type HelperPaths,
} from "./paths.ts";
import { PinnedFileError, PinnedFolder, type Owner, type PinnedFile } from "./pinned-file.ts";
import {
  isDevVersion,
  isRequestId,
  isRunVersion,
  isVersion,
  parseRequest,
  ProtocolError,
  PROTOCOL_FORMAT,
  type UpdateReason,
  type UpdateRequest,
} from "./protocol.ts";
import { unpackRelease } from "./release/archive.ts";
import { checkSignedRelease, sha256OfFile } from "./release/check.ts";
import { loadPinnedKeys } from "./release/pinned-keys.ts";
import { ReleaseRefusal } from "./release/refusal.ts";
import { compareVersions } from "./release/semver.ts";
import { StatusWriter, type Clock } from "./status.ts";
import { isAllowedBranch, readUpdateSource, type UpdateSource } from "./update-source.ts";
import { clearWork, freshWork, workPaths } from "./work.ts";

export interface VerifyDependencies {
  readonly paths: HelperPaths;
  readonly now: Clock;
  /** The service user, whose request and downloads verify reads. */
  readonly serviceUser: () => Promise<Owner>;
  /** Git mode's build user, whose output folder verify reads a build from. */
  readonly buildUser: () => Promise<Owner>;
  /** The bytes free to root in the folder. */
  readonly freeBytes: (folder: string) => Promise<number>;
  readonly log: (line: string) => void;
}

/**
 * Room for the tarball's copy and its unpacked release, with the unpacked release taken as four
 * times the tarball: a release is mostly JavaScript and a Node binary, which gzip shrinks about
 * threefold, and a quarter more covers the file system's blocks. The unpacker's own 1 GiB cap
 * bounds it whatever the guess.
 */
export const UNPACKED_TO_TARBALL = 4;

export async function systemFreeBytes(folder: string): Promise<number> {
  const { bavail, bsize } = await statfs(folder);
  return bavail * bsize;
}

const ARCHITECTURES: readonly string[] = ["x64", "arm64"];

interface RunningRelease {
  /** `current`, resolved, so a swap while verify runs changes nothing it reads. */
  readonly folder: string;
  readonly version: string;
  readonly architecture: string;
}

async function releaseValue(folder: string, name: string): Promise<string> {
  return (await readFile(join(folder, name), "utf8")).trim();
}

async function runningRelease(paths: HelperPaths, source: UpdateSource): Promise<RunningRelease> {
  const folder = await realpath(paths.currentRelease);
  const version = await releaseValue(folder, RELEASE_VERSION_FILE);
  const architecture = await releaseValue(folder, RELEASE_ARCHITECTURE_FILE);
  // Only a test instance in git mode runs a development build.
  const versionFits = isVersion(version) || (source.kind === "git" && isDevVersion(version));
  if (!versionFits || !ARCHITECTURES.includes(architecture)) {
    throw new Error(`${folder} has no valid VERSION or ARCH`);
  }
  return { folder, version, architecture };
}

/** The request, or what can be told of one that is out of form, to report it against. */
type ReceivedRequest =
  | { readonly request: UpdateRequest }
  | {
      readonly requestId: string | null;
      readonly version: string | null;
      readonly problem: string;
    };

/** The requestId and version of a request parseRequest refused, where they are well-formed. */
function salvage(text: string, problem: string): ReceivedRequest {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { requestId: null, version: null, problem };
  }
  const field = (name: string): unknown =>
    typeof value === "object" && value !== null
      ? Object.getOwnPropertyDescriptor(value, name)?.value
      : undefined;
  const requestId = field("requestId");
  const version = field("version");
  return {
    requestId: isRequestId(requestId) ? requestId : null,
    version: isRunVersion(version) ? version : null,
    problem,
  };
}

async function receiveRequest(paths: HelperPaths, owner: Owner): Promise<ReceivedRequest> {
  let text: string;
  try {
    const folder = await PinnedFolder.open(paths.requestFolder, owner);
    try {
      const file = await folder.openFile(paths.requestFileName, RELEASE_FILE_CAPS.request);
      try {
        text = (await file.read()).toString("utf8");
      } finally {
        await file.close();
      }
    } finally {
      await folder.close();
    }
  } catch (error) {
    if (error instanceof PinnedFileError)
      return { requestId: null, version: null, problem: error.message };
    throw error;
  }
  try {
    return { request: parseRequest(text) };
  } catch (error) {
    return salvage(text, error instanceof Error ? error.message : String(error));
  }
}

function refusal(reason: UpdateReason, message: string): ReleaseRefusal {
  return new ReleaseRefusal(reason, message);
}

/** Why a request is refused before anything is staged: the switch, or an unfinished update. */
async function refusalBeforeStaging(paths: HelperPaths): Promise<ReleaseRefusal | null> {
  try {
    await access(paths.switchMarker);
    return refusal(
      "switched-off",
      `Updates from Settings are off while ${paths.switchMarker} exists`,
    );
  } catch {
    // No marker: updates from Settings are on.
  }
  let phase: string;
  try {
    const journal = await readJournal(paths);
    if (journal === null) return null;
    phase = journal.phase;
  } catch (error) {
    phase = error instanceof Error ? error.message : "unknown";
  }
  return refusal(
    "interrupted",
    `Another update is unfinished (${phase}): run sudo nothomealone update-recover`,
  );
}

const PINNED_PROBLEMS = {
  missing: "download-missing",
  "too-large": "too-large",
  unsafe: "bad-request",
} as const satisfies Record<PinnedFileError["problem"], UpdateReason>;

/** The reason and detail a failed verify reports. */
function failureOf(error: unknown): { reason: UpdateReason; detail: string } {
  const detail = error instanceof Error ? error.message : String(error);
  if (error instanceof ReleaseRefusal) return { reason: error.reason, detail };
  if (error instanceof PinnedFileError) return { reason: PINNED_PROBLEMS[error.problem], detail };
  if (error instanceof Error && "code" in error && error.code === "ENOSPC") {
    return { reason: "no-space", detail };
  }
  // Anything else, such as a read error, cut the check short.
  return { reason: "interrupted", detail };
}

class Verification {
  readonly #deps: VerifyDependencies;
  readonly #source: UpdateSource;
  readonly #running: RunningRelease;
  readonly #request: UpdateRequest;
  readonly #owner: Owner;

  constructor(
    deps: VerifyDependencies,
    source: UpdateSource,
    running: RunningRelease,
    request: UpdateRequest,
    owner: Owner,
  ) {
    this.#deps = deps;
    this.#source = source;
    this.#running = running;
    this.#request = request;
    this.#owner = owner;
  }

  /** Checks and unpacks the release or the build; throws a refusal at the first thing wrong. */
  async stage(): Promise<Staged> {
    const source = this.#source;
    if (source.kind === "git") return this.#stageBuild(await this.#selectedBranch(source));
    return this.#stageRelease();
  }

  /**
   * The build user's selected-branch, read by the pinned-read rules, which a build must be of: a
   * branch config.env's NOTHOMEALONE_UPDATE_BRANCHES allows, or main. Before the first git check
   * since branches could be switched there is none, and the branch config.env starts on stands.
   */
  async #selectedBranch(source: Extract<UpdateSource, { kind: "git" }>): Promise<string> {
    const { paths } = this.#deps;
    const folder = await PinnedFolder.open(paths.buildFolder, await this.#deps.buildUser(), {
      groupReadable: true,
      ownerName: "the build user",
    });
    let text: string | null = null;
    try {
      const file = await folder.openFile(
        basename(paths.selectedBranchFile),
        MAX_SELECTED_BRANCH_BYTES,
      );
      try {
        text = (await file.read()).toString("utf8");
      } finally {
        await file.close();
      }
    } catch (error) {
      if (!(error instanceof PinnedFileError && error.problem === "missing")) throw error;
    } finally {
      await folder.close();
    }
    const branch = text === null ? source.branch : parseSelectedBranch(text);
    if (branch === null || !isAllowedBranch(source.allowedBranches, branch)) {
      throw refusal(
        "unsafe-archive",
        "selected-branch names no branch that NOTHOMEALONE_UPDATE_BRANCHES allows, nor main",
      );
    }
    return branch;
  }

  async #stageRelease(): Promise<Staged> {
    const { paths } = this.#deps;
    const { version } = this.#request;
    // A development build is unsigned: only git mode, which config.env alone turns on, takes one.
    // Refused before anything is read, whatever the downloads folder holds. Tested as a copy, as
    // the guard would narrow `version` itself to never past it.
    const requested = version;
    if (isDevVersion(requested)) {
      throw refusal(
        "bad-request",
        `${requested} is a development build, and this server updates from signed releases only`,
      );
    }
    if (compareVersions(version, this.#running.version) <= 0) {
      throw refusal("not-newer", `${version} is not newer than ${this.#running.version}`);
    }
    const keys = await loadPinnedKeys(join(this.#running.folder, RELEASE_KEYS_FOLDER));
    const names = releaseFileNames(version, this.#running.architecture);
    await freshWork(paths);
    const copies = await this.#copyDownloads(names);
    const tarballSha256 = await sha256OfFile(copies.tarball);
    checkSignedRelease(
      {
        sums: await readFile(copies.sums),
        signatures: await readFile(copies.signatures),
        tarballName: names.tarball,
        tarballSha256,
      },
      keys,
    );
    const release = await this.#unpack(copies.tarball, names.tarball);
    return this.#staged(
      names.tarball,
      tarballSha256,
      keys.map((key) => key.id),
      release,
    );
  }

  /**
   * Git mode: the build user's build of the selected branch, read from its output folder. No key
   * signs it, so what it is must be checked instead: built.json's hash of the tarball, and inside
   * it the version asked for, the commit built.json names and the selected branch.
   */
  async #stageBuild(branch: string): Promise<Staged> {
    const { paths } = this.#deps;
    const { version } = this.#request;
    await freshWork(paths);
    const owner = await this.#deps.buildUser();
    // The service user reads the output through the build user's group, so the folder may be
    // 0750 and its files 0640; neither may be writable by anyone but the build user.
    const folder = await PinnedFolder.open(paths.buildOutFolder, owner, {
      groupReadable: true,
      ownerName: "the build user",
    });
    let built: Built;
    let copy: string;
    try {
      built = await readBuilt(folder, paths.builtFileName);
      if (built.version !== version) {
        throw refusal("bad-request", `The build is ${built.version}, not ${version} as asked for`);
      }
      if (built.branch !== branch) {
        throw refusal("unsafe-archive", `The build is of branch ${built.branch}, not ${branch}`);
      }
      if (
        !ARCHITECTURES.some((arch) => releaseFileNames(version, arch).tarball === built.tarball)
      ) {
        throw refusal(
          "unsafe-archive",
          `built.json's tarball ${built.tarball} is not ${version}'s`,
        );
      }
      await this.#refuseSameCommit(built.commit);
      const tarball = await folder.openFile(built.tarball, RELEASE_FILE_CAPS.tarball);
      try {
        await this.#checkSpace(tarball.size * (1 + UNPACKED_TO_TARBALL));
        copy = join(workPaths(paths).downloads, built.tarball);
        await tarball.copyTo(copy);
      } finally {
        await tarball.close();
      }
    } finally {
      await folder.close();
    }
    // The hash of the copy, which is what is unpacked: the build user may change its own file.
    const tarballSha256 = await sha256OfFile(copy);
    if (tarballSha256 !== built.sha256) {
      throw refusal(
        "checksum-mismatch",
        `${built.tarball} has SHA-256 ${tarballSha256}, not ${built.sha256} as built.json says`,
      );
    }
    const release = await this.#unpack(copy, built.tarball);
    await this.#checkBuildInside(release, built, branch);
    return this.#staged(built.tarball, tarballSha256, [], release);
  }

  /** In place of not-newer: a build of the commit that runs now would change nothing. */
  async #refuseSameCommit(commit: string): Promise<void> {
    // A release older than COMMIT files has none: it is taken as another commit.
    const running = await releaseValue(this.#running.folder, RELEASE_COMMIT_FILE).catch(() => null);
    if (running === commit) {
      throw refusal("same-commit", `The build is of commit ${commit}, which runs now`);
    }
  }

  /** Unpacks the copy into work/release, checks the release inside, and drops the downloads. */
  async #unpack(tarball: string, tarballName: string): Promise<string> {
    const { paths } = this.#deps;
    const topFolder = tarballName.replace(/\.tar\.gz$/, "");
    const unpacked = workPaths(paths).unpacked;
    await unpackRelease({ tarball, destination: unpacked, topFolder });
    const release = join(unpacked, topFolder);
    await this.#checkUnpacked(release);
    // Apply needs only the unpacked release.
    await rm(workPaths(paths).downloads, { recursive: true, force: true });
    return release;
  }

  #staged(
    tarball: string,
    tarballSha256: string,
    keyIds: readonly string[],
    release: string,
  ): Staged {
    return {
      format: PROTOCOL_FORMAT,
      requestId: this.#request.requestId,
      fromVersion: this.#running.version,
      toVersion: this.#request.version,
      architecture: this.#running.architecture,
      tarball,
      tarballSha256,
      keyIds,
      release,
      verifiedAt: this.#deps.now().toISOString(),
    };
  }

  /** Pins the three downloads, checks there is room, and copies them into work/. */
  async #copyDownloads(names: ReturnType<typeof releaseFileNames>) {
    const folder = await PinnedFolder.open(this.#deps.paths.downloadsFolder, this.#owner);
    const opened: PinnedFile[] = [];
    try {
      const pin = async (name: string, cap: number): Promise<PinnedFile> => {
        const file = await folder.openFile(name, cap);
        opened.push(file);
        return file;
      };
      const sums = await pin(names.sums, RELEASE_FILE_CAPS.sums);
      const signatures = await pin(names.signatures, RELEASE_FILE_CAPS.signatures);
      const tarball = await pin(names.tarball, RELEASE_FILE_CAPS.tarball);
      await this.#checkSpace(
        sums.size + signatures.size + tarball.size * (1 + UNPACKED_TO_TARBALL),
      );
      const downloads = workPaths(this.#deps.paths).downloads;
      const copies = {
        sums: join(downloads, names.sums),
        signatures: join(downloads, names.signatures),
        tarball: join(downloads, names.tarball),
      };
      await sums.copyTo(copies.sums);
      await signatures.copyTo(copies.signatures);
      await tarball.copyTo(copies.tarball);
      return copies;
    } finally {
      for (const file of opened) await file.close();
      await folder.close();
    }
  }

  async #checkSpace(needed: number): Promise<void> {
    const folder = this.#deps.paths.workFolder;
    const free = await this.#deps.freeBytes(folder);
    if (free < needed) {
      throw refusal("no-space", `${folder} has ${free} bytes free; the release needs ${needed}`);
    }
  }

  /** The release inside must be the one asked for, for this machine, with its installer. */
  async #checkUnpacked(release: string): Promise<void> {
    const read = (name: string) => unpackedValue(release, name);
    const version = await read(RELEASE_VERSION_FILE);
    if (version !== this.#request.version) {
      throw refusal(
        "unsafe-archive",
        `The release's VERSION is ${version}, not ${this.#request.version}`,
      );
    }
    const architecture = await read(RELEASE_ARCHITECTURE_FILE);
    if (architecture !== this.#running.architecture) {
      throw refusal(
        "wrong-architecture",
        `The release is built for ${architecture}, this server runs ${this.#running.architecture}`,
      );
    }
    const installer = await stat(join(release, RELEASE_INSTALLER)).catch(() => null);
    if (installer?.isFile() !== true) {
      throw refusal("unsafe-archive", `The release has no ${RELEASE_INSTALLER}`);
    }
  }

  /** A build must carry the commit built.json names, built from the configured branch. */
  async #checkBuildInside(release: string, built: Built, branch: string): Promise<void> {
    const commit = await unpackedValue(release, RELEASE_COMMIT_FILE);
    if (!isCommit(commit) || commit !== built.commit) {
      throw refusal("unsafe-archive", `The build's COMMIT is ${commit}, not ${built.commit}`);
    }
    const builtBranch = await unpackedValue(release, RELEASE_BRANCH_FILE);
    if (builtBranch !== branch) {
      throw refusal("unsafe-archive", `The build's BRANCH is ${builtBranch}, not ${branch}`);
    }
  }
}

/** One of the unpacked release's one-line files; a missing one makes the archive unsafe. */
async function unpackedValue(release: string, name: string): Promise<string> {
  try {
    return await releaseValue(release, name);
  } catch {
    throw refusal("unsafe-archive", `The release has no ${name} file`);
  }
}

/** built.json, pinned and parsed; one out of form is the build's fault, never the request's. */
async function readBuilt(folder: PinnedFolder, name: string): Promise<Built> {
  const file = await folder.openFile(name, MAX_RECORD_BYTES);
  let text: string;
  try {
    text = (await file.read()).toString("utf8");
  } finally {
    await file.close();
  }
  try {
    return parseBuilt(text);
  } catch (error) {
    if (error instanceof ProtocolError) throw refusal("unsafe-archive", error.message);
    throw error;
  }
}

/** Runs verify; answers the exit code: 0 once the release is staged for apply, 1 otherwise. */
export async function verify(deps: VerifyDependencies): Promise<number> {
  const { paths, now, log } = deps;
  let source: UpdateSource;
  let running: RunningRelease;
  let owner: Owner;
  let received: ReceivedRequest;
  try {
    // config.env alone says where updates come from. Without it nothing turned git mode on, so
    // updates come from signed releases; one out of form or unreadable is a broken install.
    source = await readUpdateSource(paths.configFile).catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        return { kind: "release" } as const;
      }
      throw error;
    });
    running = await runningRelease(paths, source);
    owner = await deps.serviceUser();
    received = await receiveRequest(paths, owner);
  } catch (error) {
    // Without the running release or a request id, no status can name the run.
    log(`verify: can't start: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  const startedAt = now().toISOString();
  if (!("request" in received)) {
    if (received.requestId === null) {
      log(`verify: the request can't be read: ${received.problem}`);
      return 1;
    }
    const run = {
      requestId: received.requestId,
      fromVersion: running.version,
      toVersion: received.version ?? running.version,
    };
    await new StatusWriter(paths, now, run, startedAt).finished({
      state: "failed",
      reason: "bad-request",
      detail: received.problem,
    });
    log(`verify: refused (bad-request): ${received.problem}`);
    return 1;
  }
  const { request } = received;
  const status = new StatusWriter(
    paths,
    now,
    { requestId: request.requestId, fromVersion: running.version, toVersion: request.version },
    startedAt,
  );
  const early = await refusalBeforeStaging(paths);
  if (early !== null) {
    // An unfinished update's work folder is left for update-recover.
    await status.finished({ state: "failed", reason: early.reason, detail: early.message });
    log(`verify: refused (${early.reason}): ${early.message}`);
    return 1;
  }
  await status.running("checking");
  try {
    const staged = await new Verification(deps, source, running, request, owner).stage();
    await writeStaged(paths, staged);
    await writeJournal(paths, {
      format: PROTOCOL_FORMAT,
      phase: "verified",
      requestId: staged.requestId,
      fromVersion: staged.fromVersion,
      toVersion: staged.toVersion,
      release: staged.release,
      snapshot: null,
      dataTouched: false,
    });
    await status.running("checking");
    log(`verify: ${staged.toVersion} is verified and staged in ${staged.release}`);
    return 0;
  } catch (error) {
    const { reason, detail } = failureOf(error);
    await clearWork(paths);
    await status.finished({ state: "failed", reason, detail });
    log(`verify: refused (${reason}): ${detail}`);
    return 1;
  }
}
