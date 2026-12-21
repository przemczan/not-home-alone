import { join } from "node:path";
import { MAX_REQUEST_BYTES } from "./protocol.ts";

/**
 * Every path, unit and name the helper and the app share
 * (docs/installation/updates-and-backups.md#the-helper-service). Tests pass their own, rooted in a
 * temporary folder.
 */
export interface HelperPaths {
  /** The folder the app writes the request into: the service user's, mode 0700. */
  readonly requestFolder: string;
  /** The request file's name inside requestFolder. */
  readonly requestFileName: string;
  /** The folder the app downloads a release into: the service user's, mode 0700. */
  readonly downloadsFolder: string;
  /** The helper's own state folder: root's, mode 0755, so the app reads status.json. */
  readonly stateFolder: string;
  readonly statusFile: string;
  readonly journalFile: string;
  readonly stagedFile: string;
  /** Pinned copies of the request and the downloads, and the unpacked release. */
  readonly workFolder: string;
  /** /opt/nothomealone: one folder per version, with the `current` and `previous` links. */
  readonly installFolder: string;
  readonly currentRelease: string;
  /** Updates from Settings are off while this file exists. */
  readonly switchMarker: string;
  /** The rule as the installer keeps it, to put back with `update-from-ui on`. */
  readonly polkitRuleSource: string;
  /** The rule polkit reads, present only while updates from Settings are on. */
  readonly polkitRuleInstalled: string;
  /** The installer's command wrapper, which runs `backup` and `restore` as the installed release. */
  readonly wrapper: string;
  /** The app's settings, with LISTEN_PORT. */
  readonly configFile: string;
  readonly passwdFile: string;
}

export const SERVICE_USER = "nothomealone";
export const APP_UNIT = "nothomealone.service";
export const VERIFY_UNIT = "nothomealone-update.service";
export const APPLY_UNIT = "nothomealone-update-apply.service";
export const POLKIT_RULE_NAME = "50-nothomealone-update.rules";

export const RELEASE_VERSION_FILE = "VERSION";
export const RELEASE_ARCHITECTURE_FILE = "ARCH";
export const RELEASE_REPOSITORY_FILE = "REPOSITORY";
/** The full sha of the commit a build was made from, which every build carries. */
export const RELEASE_COMMIT_FILE = "COMMIT";
/** The branch a development build was made from; a release or a beta carries none. */
export const RELEASE_BRANCH_FILE = "BRANCH";
export const RELEASE_KEYS_FOLDER = "release-signing-keys";
export const RELEASE_INSTALLER = "installer/install.sh";

/** The paths of a script install, under `root` (`/` on a server). */
export function helperPaths(root = "/"): HelperPaths {
  const stateFolder = join(root, "var/lib/nothomealone-update");
  const installFolder = join(root, "opt/nothomealone");
  return {
    requestFolder: join(root, "run/nothomealone/update-requests"),
    requestFileName: "update.json",
    downloadsFolder: join(root, "var/lib/nothomealone/updates"),
    stateFolder,
    statusFile: join(stateFolder, "status.json"),
    journalFile: join(stateFolder, "journal.json"),
    stagedFile: join(stateFolder, "staged.json"),
    workFolder: join(stateFolder, "work"),
    installFolder,
    currentRelease: join(installFolder, "current"),
    switchMarker: join(root, "etc/nothomealone/update-from-ui-off"),
    polkitRuleSource: join(root, "usr/lib/nothomealone", POLKIT_RULE_NAME),
    polkitRuleInstalled: join(root, "etc/polkit-1/rules.d", POLKIT_RULE_NAME),
    wrapper: join(root, "usr/local/bin/nothomealone"),
    configFile: join(root, "etc/nothomealone/config.env"),
    passwdFile: join(root, "etc/passwd"),
  };
}

/** The three files of a release download, as the release page names them. */
export function releaseFileNames(version: string, architecture: string) {
  return {
    sums: "SHA256SUMS",
    signatures: "SHA256SUMS.sig",
    tarball: `nothomealone-${version}-linux-${architecture}.tar.gz`,
  } as const;
}

/** The size caps the app's download and the helper's verify both hold a release's files to. */
export const RELEASE_FILE_CAPS = {
  request: MAX_REQUEST_BYTES,
  sums: 16 * 1024,
  signatures: 4 * 1024,
  tarball: 256 * 1024 * 1024,
} as const;
