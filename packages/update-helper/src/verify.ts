// The helper's verify step (docs/installation/updates-and-backups.md#the-helper-service), run by
// nothomealone-update.service as root with CAP_DAC_READ_SEARCH alone and no network. It reads the
// app's request and downloads through pinned copies, checks the release with the keys the running
// release pins, unpacks it into its own work folder and records it in staged.json and the journal.
// Exit 0 only then, as systemd starts the apply step on success; any refusal writes a failed status.
import { access, readFile, realpath, rm, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { readJournal, writeJournal, writeStaged, type Staged } from "./journal.ts";
import {
  RELEASE_ARCHITECTURE_FILE,
  RELEASE_FILE_CAPS,
  RELEASE_INSTALLER,
  RELEASE_KEYS_FOLDER,
  RELEASE_VERSION_FILE,
  releaseFileNames,
  type HelperPaths,
} from "./paths.ts";
import { PinnedFileError, PinnedFolder, type Owner, type PinnedFile } from "./pinned-file.ts";
import {
  isRequestId,
  isVersion,
  parseRequest,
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
import { clearWork, freshWork, workPaths } from "./work.ts";

export interface VerifyDependencies {
  readonly paths: HelperPaths;
  readonly now: Clock;
  /** The service user, whose request and downloads verify reads. */
  readonly serviceUser: () => Promise<Owner>;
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

async function runningRelease(paths: HelperPaths): Promise<RunningRelease> {
  const folder = await realpath(paths.currentRelease);
  const version = await releaseValue(folder, RELEASE_VERSION_FILE);
  const architecture = await releaseValue(folder, RELEASE_ARCHITECTURE_FILE);
  if (!isVersion(version) || !ARCHITECTURES.includes(architecture)) {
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
    version: isVersion(version) ? version : null,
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
  readonly #running: RunningRelease;
  readonly #request: UpdateRequest;
  readonly #owner: Owner;

  constructor(
    deps: VerifyDependencies,
    running: RunningRelease,
    request: UpdateRequest,
    owner: Owner,
  ) {
    this.#deps = deps;
    this.#running = running;
    this.#request = request;
    this.#owner = owner;
  }

  /** Checks and unpacks the release; throws a refusal at the first thing wrong. */
  async stage(): Promise<Staged> {
    const { paths } = this.#deps;
    const { version } = this.#request;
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
    const topFolder = names.tarball.replace(/\.tar\.gz$/, "");
    const unpacked = workPaths(paths).unpacked;
    await unpackRelease({ tarball: copies.tarball, destination: unpacked, topFolder });
    const release = join(unpacked, topFolder);
    await this.#checkUnpacked(release);
    // Apply needs only the unpacked release.
    await rm(workPaths(paths).downloads, { recursive: true, force: true });
    return {
      format: PROTOCOL_FORMAT,
      requestId: this.#request.requestId,
      fromVersion: this.#running.version,
      toVersion: version,
      architecture: this.#running.architecture,
      tarball: names.tarball,
      tarballSha256,
      keyIds: keys.map((key) => key.id),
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
    const read = async (name: string): Promise<string> => {
      try {
        return await releaseValue(release, name);
      } catch {
        throw refusal("unsafe-archive", `The release has no ${name} file`);
      }
    };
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
}

/** Runs verify; answers the exit code: 0 once the release is staged for apply, 1 otherwise. */
export async function verify(deps: VerifyDependencies): Promise<number> {
  const { paths, now, log } = deps;
  let running: RunningRelease;
  let owner: Owner;
  let received: ReceivedRequest;
  try {
    running = await runningRelease(paths);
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
    const staged = await new Verification(deps, running, request, owner).stage();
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
