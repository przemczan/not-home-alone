import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  helperPaths,
  isVersion,
  RELEASE_ARCHITECTURE_FILE,
  RELEASE_KEYS_FOLDER,
  RELEASE_REPOSITORY_FILE,
} from "@nothomealone/update-helper";

export const releaseArchitectures = ["x64", "arm64"] as const;
export type ReleaseArchitecture = (typeof releaseArchitectures)[number];

/** Where the installer puts the helper's code, which the verify and apply units run. */
const HELPER_MAIN = "usr/lib/nothomealone/helper/main.js";

/** The release the server runs from, as its top folder's files tell it. */
export interface RunningRelease {
  /** The server's release: `VERSION`, or the repository's version (platform/release.ts). */
  readonly version: string;
  /** `ARCH`, or the machine's where there is none. */
  readonly architecture: ReleaseArchitecture;
  /** `owner/name` from the signed `REPOSITORY` file; null without one, which updates need. */
  readonly repository: string | null;
  /** The keys the release pins, which a downloaded release must be signed with; null without a release. */
  readonly keysFolder: string | null;
  /**
   * Installed by the install script, so the helper service can update it: the release sits in
   * `/opt/nothomealone/<version>/`, the helper is installed and systemd runs the machine.
   */
  readonly scriptInstall: boolean;
}

export interface RunningReleaseOptions {
  /**
   * The release's top folder, two levels up from `server/dist/main.js`; undefined where the server
   * runs from no release, as in tests, which updates from Settings don't support.
   */
  readonly releaseRoot: string | undefined;
  /** The server's release, as `readRelease` read it and `GET /api/meta` answers it. */
  readonly release: string;
  /** Where the machine's folders are; `/` on a server, a temporary folder in tests. */
  readonly filesystemRoot?: string;
  /** The machine's architecture, as `process.arch` names it. */
  readonly machineArchitecture?: string;
}

/** A GitHub `owner/name`, as the signed `REPOSITORY` file holds it. */
export const REPOSITORY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;

/** Reads the running release once, at start: a release's files don't change while it runs. */
export function readRunningRelease(options: RunningReleaseOptions): RunningRelease {
  const machine = options.machineArchitecture ?? process.arch;
  const machineArchitecture = machine === "arm64" ? "arm64" : "x64";
  if (options.releaseRoot === undefined) {
    return {
      version: options.release,
      architecture: machineArchitecture,
      repository: null,
      keysFolder: null,
      scriptInstall: false,
    };
  }
  const filesystemRoot = options.filesystemRoot ?? "/";
  const root = realRoot(options.releaseRoot);
  const architecture = readLine(join(root, RELEASE_ARCHITECTURE_FILE));
  const repository = readLine(join(root, RELEASE_REPOSITORY_FILE));
  return {
    version: options.release,
    architecture: isArchitecture(architecture) ? architecture : machineArchitecture,
    repository: repository !== undefined && REPOSITORY_PATTERN.test(repository) ? repository : null,
    keysFolder: join(root, RELEASE_KEYS_FOLDER),
    scriptInstall:
      dirname(root) === realRoot(helperPaths(filesystemRoot).installFolder) &&
      isVersion(options.release) &&
      isArchitecture(architecture) &&
      existsSync(join(filesystemRoot, HELPER_MAIN)) &&
      existsSync(join(filesystemRoot, "run/systemd/system")),
  };
}

/** Node runs `current/server/dist/main.js` by its real path; a caller may still hand a link. */
function realRoot(releaseRoot: string): string {
  try {
    return realpathSync(releaseRoot);
  } catch {
    return releaseRoot;
  }
}

function readLine(file: string): string | undefined {
  try {
    const line = readFileSync(file, "utf8").trim();
    return line === "" ? undefined : line;
  } catch {
    return undefined;
  }
}

function isArchitecture(value: string | undefined): value is ReleaseArchitecture {
  return releaseArchitectures.some((architecture) => architecture === value);
}
