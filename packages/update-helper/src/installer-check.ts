// The helper's check-installer step, for `sudo nothomealone update`
// (docs/installation/updates-and-backups.md#updating-from-the-servers-shell). The wrapper downloads
// a release's SHA256SUMS, SHA256SUMS.sig and install.sh into a folder of root's; this checks that
// SHA256SUMS is signed by a key the running release pins and lists install.sh with its hash, and
// answers the version the release holds for this machine. Only then does the wrapper run install.sh,
// so it is trusted as far as the release's tarball is, never on HTTPS alone.
import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { join } from "node:path";
import { RELEASE_ARCHITECTURE_FILE, RELEASE_KEYS_FOLDER, type HelperPaths } from "./paths.ts";
import { loadPinnedKeys } from "./release/pinned-keys.ts";
import { ReleaseRefusal } from "./release/refusal.ts";
import { SIGNATURES_FILE, SignatureError, verifySums } from "./release/signatures.ts";
import { parseSums, SUMS_FILE, SumsError } from "./release/sums.ts";

/** The one-line installer, as each release attaches it. */
export const BOOTSTRAP_FILE = "install.sh";

/** A release's version, a prerelease such as 1.0.0-rc.1 too, as the bootstrap's VERSION_PATTERN. */
const RELEASE_VERSION = "[0-9]+\\.[0-9]+\\.[0-9]+(?:-[0-9A-Za-z.-]+)?";

const ARCHITECTURES: readonly string[] = ["x64", "arm64"];

export interface InstallerCheckDependencies {
  readonly paths: HelperPaths;
  /** Where the release's version goes, alone on its line. */
  readonly print: (line: string) => void;
  /** Where a refusal's reason goes. */
  readonly printError: (line: string) => void;
}

/** Why the downloaded files can't be trusted, for the admin. */
class InstallerRefusal extends Error {
  override readonly name = "InstallerRefusal";
}

/** The running release's architecture, from `current` resolved once, with its pinned keys. */
async function runningRelease(paths: HelperPaths) {
  const folder = await realpath(paths.currentRelease);
  const architecture = (await readFile(join(folder, RELEASE_ARCHITECTURE_FILE), "utf8")).trim();
  if (!ARCHITECTURES.includes(architecture)) {
    throw new InstallerRefusal(`${folder} has no valid ${RELEASE_ARCHITECTURE_FILE}`);
  }
  const keys = await loadPinnedKeys(join(folder, RELEASE_KEYS_FOLDER));
  return { architecture, keys };
}

async function readDownload(folder: string, name: string): Promise<Buffer> {
  try {
    return await readFile(join(folder, name));
  } catch {
    throw new InstallerRefusal(`There is no ${name} in ${folder}`);
  }
}

/** The version of the one tarball SHA256SUMS lists for the architecture. */
function tarballVersion(names: readonly string[], architecture: string): string {
  const pattern = new RegExp(
    `^nothomealone-(${RELEASE_VERSION})-linux-${architecture}\\.tar\\.gz$`,
  );
  const versions = names.flatMap((name) => pattern.exec(name)?.[1] ?? []);
  const [version] = versions;
  if (version === undefined || versions.length > 1) {
    throw new InstallerRefusal(
      `${SUMS_FILE} lists ${String(versions.length)} tarballs for linux-${architecture}, not one`,
    );
  }
  return version;
}

/** The release's version once the folder's install.sh is the one its signed SHA256SUMS lists. */
async function checkedVersion(folder: string, paths: HelperPaths): Promise<string> {
  const { architecture, keys } = await runningRelease(paths);
  const sums = await readDownload(folder, SUMS_FILE);
  const signatures = await readDownload(folder, SIGNATURES_FILE);
  verifySums(sums, signatures.toString("utf8"), keys);
  const listed = parseSums(sums.toString("utf8"));
  const installer = listed.find((sum) => sum.name === BOOTSTRAP_FILE);
  if (installer === undefined) {
    throw new InstallerRefusal(`${SUMS_FILE} doesn't list ${BOOTSTRAP_FILE}`);
  }
  const bootstrap = await readDownload(folder, BOOTSTRAP_FILE);
  if (createHash("sha256").update(bootstrap).digest("hex") !== installer.sha256) {
    throw new InstallerRefusal(`${BOOTSTRAP_FILE} doesn't match ${SUMS_FILE}`);
  }
  return tarballVersion(
    listed.map((sum) => sum.name),
    architecture,
  );
}

/** Prints the release's version and answers 0, or prints why not and answers 1. */
export async function checkInstaller(
  folder: string,
  deps: InstallerCheckDependencies,
): Promise<number> {
  try {
    deps.print(await checkedVersion(folder, deps.paths));
    return 0;
  } catch (error) {
    if (
      error instanceof InstallerRefusal ||
      error instanceof ReleaseRefusal ||
      error instanceof SignatureError ||
      error instanceof SumsError
    ) {
      deps.printError(error.message);
      return 1;
    }
    throw error;
  }
}
