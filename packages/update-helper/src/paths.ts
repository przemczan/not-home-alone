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
  /**
   * Git mode's state folder (docs/installation/git-mode.md): the build user's, mode 0750, group
   * nothomealone-build, which the service user is in, so the app reads head.json and the build's
   * status, and the pre-update guard reads the tarball.
   */
  readonly buildFolder: string;
  /** The git check's clone of the configured branch, never checked out. */
  readonly buildRepository: string;
  /** The clean checkout of the commit a build makes, branch code's only place to run. */
  readonly buildWorktree: string;
  /** The git check's head.json: the branch's latest commit and the version a build of it has. */
  readonly headFile: string;
  /** The build's build-status.json: its phase, a log tail and its warnings. */
  readonly buildStatusFile: string;
  /** The build's output: the tarball and built.json, which verify reads by the pinned-read rules. */
  readonly buildOutFolder: string;
  readonly builtFileName: string;
  /** The branch the instance is on, which only the build user's units write. */
  readonly selectedBranchFile: string;
  /** The switch unit's switch.json: what it found on the branch looked at, or why it refused. */
  readonly branchSwitchFile: string;
  /**
   * The folder the app writes the switch request into: the service user's, mode 0750, group
   * nothomealone-build, so the switch unit reads it. Inside the app's own 0700 runtime folder, so
   * the switch unit sees it at {@link branchSwitchRequestMount}, where systemd binds it.
   */
  readonly branchSwitchRequestFolder: string;
  /** {@link branchSwitchRequestFolder} as the switch unit sees it. */
  readonly branchSwitchRequestMount: string;
  /** The switch request's file name inside its folder. */
  readonly branchSwitchRequestFileName: string;
}

export const SERVICE_USER = "nothomealone";
export const APP_UNIT = "nothomealone.service";
export const VERIFY_UNIT = "nothomealone-update.service";
export const APPLY_UNIT = "nothomealone-update-apply.service";
export const POLKIT_RULE_NAME = "50-nothomealone-update.rules";
/** Git mode's unprivileged user, which fetches the branch and builds it. */
export const BUILD_USER = "nothomealone-build";
export const GIT_CHECK_UNIT = "nothomealone-update-git-check.service";
export const BUILD_UNIT = "nothomealone-update-build.service";
export const SWITCH_UNIT = "nothomealone-update-switch.service";

export const RELEASE_VERSION_FILE = "VERSION";
export const RELEASE_ARCHITECTURE_FILE = "ARCH";
export const RELEASE_REPOSITORY_FILE = "REPOSITORY";
/** The full sha of the commit a build was made from, which every build carries. */
export const RELEASE_COMMIT_FILE = "COMMIT";
/** The branch a development build was made from; a release or a beta carries none. */
export const RELEASE_BRANCH_FILE = "BRANCH";
/** The hash of the ffmpeg recipe and pins a build was made with (scripts/release/ffmpeg-recipe.ts). */
export const RELEASE_FFMPEG_RECIPE_FILE = "FFMPEG_RECIPE";
export const RELEASE_KEYS_FOLDER = "release-signing-keys";
export const RELEASE_INSTALLER = "installer/install.sh";

/** The paths of a script install, under `root` (`/` on a server). */
export function helperPaths(root = "/"): HelperPaths {
  const stateFolder = join(root, "var/lib/nothomealone-update");
  const installFolder = join(root, "opt/nothomealone");
  const buildFolder = join(root, "var/lib/nothomealone-build");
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
    buildFolder,
    buildRepository: join(buildFolder, "repository"),
    buildWorktree: join(buildFolder, "worktree"),
    headFile: join(buildFolder, "head.json"),
    buildStatusFile: join(buildFolder, "build-status.json"),
    buildOutFolder: join(buildFolder, "out"),
    builtFileName: "built.json",
    selectedBranchFile: join(buildFolder, "selected-branch"),
    branchSwitchFile: join(buildFolder, "switch.json"),
    branchSwitchRequestFolder: join(root, "run/nothomealone/switch-requests"),
    branchSwitchRequestMount: join(root, "run/nothomealone-switch-requests"),
    branchSwitchRequestFileName: "switch.json",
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
