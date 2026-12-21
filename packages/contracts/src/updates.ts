import { z } from "zod";
import { installMethods } from "./backups.ts";
import { defineRoute } from "./route.ts";

/**
 * Whether Settings can install an update: `unsupported` outside a script install of a signed
 * release, `checks-off` under `UPDATE_CHECK=false`, `switched-off` after
 * `sudo nothomealone update-from-ui off` (docs/installation/decisions/0005-helper-service.md).
 */
export const updateAvailabilities = [
  "available",
  "switched-off",
  "checks-off",
  "unsupported",
] as const;
export type UpdateAvailability = (typeof updateAvailabilities)[number];

/** An update run's state, as the helper service reports it (docs/installation/updates-and-backups.md#the-helper-service). */
export const updateRunStates = [
  "running",
  "succeeded",
  "rolled-back",
  "failed",
  "interrupted",
] as const;
export type UpdateRunState = (typeof updateRunStates)[number];

/**
 * The step a run is at, or ended at: the app downloads a release, or in git mode has the server
 * build the branch; the helper does the rest.
 */
export const updateRunSteps = [
  "downloading",
  "building",
  "checking",
  "backing-up",
  "installing",
  "restarting",
  "rolling-back",
] as const;
export type UpdateRunStep = (typeof updateRunSteps)[number];

/** Why a run failed, was rolled back or was refused, as a code the screen words. */
export const updateRunReasons = [
  "switched-off",
  "busy",
  "interrupted",
  "bad-request",
  "download-missing",
  "build-failed",
  "too-large",
  "no-space",
  "no-pinned-keys",
  "bad-signature",
  "checksum-mismatch",
  "not-newer",
  "same-commit",
  "wrong-architecture",
  "unsafe-archive",
  "migrations-missing",
  "rollback-unsafe",
  "backup-failed",
  "install-failed",
  "start-failed",
  "unhealthy",
  "rollback-failed",
] as const;
export type UpdateRunReason = (typeof updateRunReasons)[number];

const CORE_VERSION = String.raw`(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})`;
const PRERELEASE_IDENTIFIER = String.raw`(?:0|[1-9]\d{0,8}|\d*[A-Za-z-][0-9A-Za-z-]{0,19})`;
const PRERELEASE = String.raw`(?:-${PRERELEASE_IDENTIFIER}(?:\.${PRERELEASE_IDENTIFIER}){0,3})`;

/**
 * A release's version as it is tagged: X.Y.Z with no leading zeros, and for a beta a SemVer
 * pre-release part, as the update helper's `isVersion` takes it.
 */
export const releaseVersionSchema = z
  .string()
  .regex(new RegExp(`^${CORE_VERSION}${PRERELEASE}?$`))
  .describe("A release's version, `X.Y.Z`, such as `1.4.0`, or a beta's, such as `1.4.0-beta.1`.");

/**
 * A version an update run names: a release's or a beta's, or in git mode a development build's
 * `<next X.Y.Z>-dev+<sha7>`, as the update helper's `isRunVersion` takes it. One pattern rather than
 * a union, so the generated clients keep it a plain string.
 */
export const devOrReleaseVersionSchema = z
  .string()
  .regex(new RegExp(`^${CORE_VERSION}(?:${PRERELEASE}|-dev\\+[0-9a-f]{7})?$`))
  .describe(
    "A release's version, such as `1.4.0`, a beta's, such as `1.4.0-beta.1`, or in git mode a development build's, such as `1.5.0-dev+0123abc`.",
  );

export const updateRunSchema = z
  .strictObject({
    requestId: z.uuid().describe("The run's id."),
    fromVersion: devOrReleaseVersionSchema.describe(
      "The version running when the run was asked for.",
    ),
    toVersion: devOrReleaseVersionSchema.describe("The version the run installs."),
    state: z
      .enum(updateRunStates)
      .describe(
        "`running`, or how it ended: `succeeded`, `rolled-back` to the version before, `failed` before anything changed, or `interrupted`, which `sudo nothomealone update-recover` finishes.",
      ),
    step: z
      .enum(updateRunSteps)
      .describe(
        "The step it is at, or the step it ended at: `building` the branch on the server in git mode; the server restarts while `restarting`.",
      ),
    reason: z
      .enum(updateRunReasons)
      .nullable()
      .describe(
        "Why it failed, was rolled back or was interrupted; null while running or once it succeeded.",
      ),
    startedAt: z.iso.datetime().describe("When it was asked for."),
    finishedAt: z.iso.datetime().nullable().describe("When it ended; null while it runs."),
  })
  .describe("The last update run.");

export type UpdateRun = z.infer<typeof updateRunSchema>;

export const updatesSchema = z
  .strictObject({
    availability: z
      .enum(updateAvailabilities)
      .describe(
        "Whether an update can be installed from Settings: `available`, or why not: `switched-off` on the server, `checks-off` by `UPDATE_CHECK=false`, or `unsupported` by this install.",
      ),
    run: updateRunSchema.nullable().describe("The last update run; null before the first."),
  })
  .describe("Whether updates can be installed from Settings, and the last run.");

export type Updates = z.infer<typeof updatesSchema>;

export const installUpdateSchema = z
  .strictObject({
    version: devOrReleaseVersionSchema.describe(
      "The release to install, newer than the one running; in git mode, the version of the branch's latest commit.",
    ),
  })
  .describe("The release, or in git mode the branch's latest commit, to install.");

export type InstallUpdate = z.infer<typeof installUpdateSchema>;

/** The release notes kept and shown at most, in characters; a longer body is cut. */
export const RELEASE_NOTES_MAX_LENGTH = 20_000;

/** Why the last release check failed, as a code the screen words. */
export const releaseCheckFailures = ["network", "bad-answer", "rate-limited"] as const;
export type ReleaseCheckFailure = (typeof releaseCheckFailures)[number];

export const releaseSchema = z
  .strictObject({
    version: releaseVersionSchema.describe("The release's version."),
    url: z
      .url({ protocol: /^https$/, hostname: /^github\.com$/ })
      .describe("The release's page on GitHub, with its notes."),
    notes: z
      .string()
      .max(RELEASE_NOTES_MAX_LENGTH)
      .describe("The release notes as plain text, cut to 20,000 characters; never HTML."),
    publishedAt: z.iso.datetime().describe("When the release was published."),
  })
  .describe("A published release on GitHub.");

export type Release = z.infer<typeof releaseSchema>;

export const releaseCheckSchema = z
  .strictObject({
    enabled: z
      .boolean()
      .describe("Whether the server asks GitHub for releases; `UPDATE_CHECK=false` turns it off."),
    lastCheckedAt: z.iso
      .datetime()
      .nullable()
      .describe("When the last good answer came; null before the first."),
    lastFailedAt: z.iso
      .datetime()
      .nullable()
      .describe("When the last check failed, if it failed after the last good answer; else null."),
    failure: z
      .enum(releaseCheckFailures)
      .nullable()
      .describe(
        "Why the last check failed: `network`, a `bad-answer` from GitHub, or `rate-limited` by GitHub; null when it didn't.",
      ),
  })
  .describe("The release check's state.");

export type ReleaseCheck = z.infer<typeof releaseCheckSchema>;

/** Where an install's updates come from: signed releases, or on a test instance one git branch. */
export const updateSources = ["release", "git"] as const;
export type UpdateSource = (typeof updateSources)[number];

/** A build warning kept and shown at most, in characters, as the build's status holds it. */
export const BUILD_WARNING_MAX_LENGTH = 500;

/** The branch a git-mode instance goes back to when its branch is deleted on the remote. */
export const MAIN_BRANCH = "main";

/**
 * A branch name with git's safe characters, no `..` and no `-` or `/` first, at most 255
 * characters: the helper's safe-ref rule (packages/update-helper/src/update-source.ts).
 */
export const branchNameSchema = z
  .string()
  .regex(/^(?!.*\.\.)(?!.*\/\/)(?!.*\/$)(?!.*\.lock$)[A-Za-z0-9._][A-Za-z0-9._/-]{0,254}$/)
  .describe("A git branch's name, such as `main` or `feature/lists`.");

export const gitUpdatesSchema = z
  .strictObject({
    repository: z
      .string()
      .describe(
        "The repository the branch is fetched from, as the installer's config.env names it.",
      ),
    branch: z.string().describe("The branch this test instance is on, which updates build."),
    branches: z
      .array(z.string())
      .describe(
        "The remote's branches it may switch to, as the last git check listed them: main and those matching `allowedBranches`, sorted.",
      ),
    allowedBranches: z
      .string()
      .describe(
        "The glob of the branches it may switch to besides main, config.env's `NOTHOMEALONE_UPDATE_BRANCHES`; `*` for any.",
      ),
    returnedToMain: z
      .strictObject({
        branch: z.string().describe("The branch that was deleted."),
        at: z.iso.datetime().describe("When the git check went back to main."),
      })
      .nullable()
      .describe(
        "Set when the branch it was on was deleted on the remote (likely merged), so it went back to main; until an install of main. Null otherwise.",
      ),
    latestCommit: z
      .string()
      .regex(/^[0-9a-f]{40}$/)
      .nullable()
      .describe(
        "The full sha of the branch's latest commit the last check found; null before one.",
      ),
    latestVersion: devOrReleaseVersionSchema
      .nullable()
      .describe(
        "The version a build of the latest commit has, `<next>-dev+<sha7>`; null before one.",
      ),
    checkedAt: z.iso
      .datetime()
      .nullable()
      .describe("When the git check last ran; null before the first."),
    failure: z
      .string()
      .max(2000)
      .nullable()
      .describe(
        "Why the last git check failed, as the check words it, such as no access to the repository; null when it didn't.",
      ),
    buildWarning: z
      .string()
      .max(BUILD_WARNING_MAX_LENGTH)
      .nullable()
      .describe(
        "A warning of the last build, such as its ffmpeg recipe differing from the running release's; null when there is none.",
      ),
  })
  .describe("Git mode: the branch updates come from, its latest commit and the last check.");

export type GitUpdates = z.infer<typeof gitUpdatesSchema>;

export const updatesOverviewSchema = z
  .strictObject({
    installMethod: z
      .enum(installMethods)
      .describe("How the instance was installed: `script`, or the `container` image."),
    running: z
      .strictObject({
        version: z.string().describe("The version running."),
        architecture: z.enum(["x64", "arm64"]).describe("The machine's architecture."),
        commit: z
          .string()
          .regex(/^[0-9a-f]{40}$/)
          .nullable()
          .describe("The full sha of the commit the release was built from; null when unknown."),
        branch: z
          .string()
          .nullable()
          .describe(
            "The branch a development build was made from; null for a release or a beta. Releases aren't offered to a development build.",
          ),
      })
      .describe("The release running."),
    repository: z
      .string()
      .nullable()
      .describe(
        "The GitHub repository releases come from, `owner/name`, as the install script's one-liner names it; null for a build that names none.",
      ),
    source: z
      .enum(updateSources)
      .describe(
        "Where updates come from: `release`, or `git` on a test instance that builds one branch's latest commit.",
      ),
    git: gitUpdatesSchema
      .nullable()
      .describe("The branch and its latest commit in git mode; null otherwise."),
    check: releaseCheckSchema,
    latest: releaseSchema
      .nullable()
      .describe(
        "The latest release the last good check found; null before one, or when there is none.",
      ),
    newer: z
      .boolean()
      .describe(
        "Whether the latest release is newer than the one running; in git mode, whether the branch's latest commit differs from the one running.",
      ),
    older: z
      .boolean()
      .describe(
        "Whether the latest release is older than the one running, which Settings never installs.",
      ),
    sameTrack: z
      .boolean()
      .describe(
        "Whether the latest release is on the running release's image tag track (`0.Y` while the major is 0, else the major), which `docker compose pull` follows.",
      ),
    availability: updatesSchema.shape.availability,
    run: updatesSchema.shape.run,
  })
  .describe(
    "Settings › Updates: the release running, the latest release, the check and the last run.",
  );

export type UpdatesOverview = z.infer<typeof updatesOverviewSchema>;

export const updateSettingsSchema = z
  .strictObject({
    includeBetas: z
      .boolean()
      .describe(
        "Whether the release check counts beta versions (GitHub pre-releases) when it looks for the latest release, which Settings then offers to install. Off by default.",
      ),
  })
  .describe("How the server looks for updates.");

export type UpdateSettings = z.infer<typeof updateSettingsSchema>;

export const switchUpdateBranchSchema = z
  .strictObject({
    branch: branchNameSchema.describe(
      "The branch to switch to: main, or one of the overview's `git.branches`.",
    ),
  })
  .describe("The branch a git-mode test instance switches to.");

export type SwitchUpdateBranch = z.infer<typeof switchUpdateBranchSchema>;

/** Settings › Updates (docs/installation/decisions/0014-updates-screen.md). */
export const updatesRoutes = {
  getUpdates: defineRoute({
    method: "get",
    path: "/api/v1/updates",
    operationId: "getUpdates",
    description:
      "Answers the release running, the latest release the check found, the last check or its failure, whether updates can be installed from Settings, and the last run. Admins only.",
    access: "admin",
    responses: { 200: updatesOverviewSchema },
  }),
  checkForUpdates: defineRoute({
    method: "post",
    path: "/api/v1/updates/check",
    operationId: "checkForUpdates",
    description:
      "Asks GitHub for the latest release now, or in git mode runs the git check of the branch, and answers the overview; a failed check still answers 200, with the failure. Once a minute and 10 times an hour per instance: `rate-limited` with `Retry-After` beyond that. `release-check-off` under `UPDATE_CHECK=false`. Admins only.",
    access: "admin",
    responses: { 200: updatesOverviewSchema },
  }),
  getUpdateSettings: defineRoute({
    method: "get",
    path: "/api/v1/updates/settings",
    operationId: "getUpdateSettings",
    description:
      "Answers how the server looks for updates: whether beta versions count. Admins only.",
    access: "admin",
    responses: { 200: updateSettingsSchema },
  }),
  changeUpdateSettings: defineRoute({
    method: "put",
    path: "/api/v1/updates/settings",
    operationId: "changeUpdateSettings",
    description:
      "Changes whether beta versions count as the latest release, then checks for releases again when Check now's limit allows, and answers the settings. Turned off, a beta the last check found is no longer offered. Admins only.",
    access: "admin",
    request: { body: updateSettingsSchema },
    responses: { 200: updateSettingsSchema },
  }),
  getUpdateRun: defineRoute({
    method: "get",
    path: "/api/v1/updates/run",
    operationId: "getUpdateRun",
    description:
      "Answers whether an update can be installed from Settings, and the last run with its step and result. Admins only.",
    access: "admin",
    responses: { 200: updatesSchema },
  }),
  installUpdate: defineRoute({
    method: "post",
    path: "/api/v1/updates/install",
    operationId: "installUpdate",
    description:
      "Starts installing the latest release: the server downloads it, checks its signature (in git mode, builds the branch's latest commit instead), and the helper service backs up, installs and restarts, rolling back on failure. Answers at once; `GET /api/v1/updates/run` follows the run. `update-in-progress` while a run is active, `update-not-latest` for any release but the latest the check found, `update-not-newer` for a release not newer than the one running, `update-same-commit` in git mode for the commit running, `updates-unavailable` when updates from Settings are off or unsupported. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { body: installUpdateSchema },
    responses: { 202: updatesSchema.describe("The new run, downloading.") },
  }),
  switchUpdateBranch: defineRoute({
    method: "post",
    path: "/api/v1/updates/branch",
    operationId: "switchUpdateBranch",
    description:
      "In git mode, switches the branch updates build: the server has the branch's migration journal read, and switches only when it lists every migration the database ran, then runs the git check of the new branch and answers the overview. Nothing installs: Update builds the branch. `branch-migrations-missing` when the branch lacks a migration the database ran, `branch-switch-failed` when the branch can't be fetched or isn't allowed, `update-in-progress` while a run, a check or a build is active, `updates-unavailable` outside git mode or when updates from Settings are off. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { body: switchUpdateBranchSchema },
    responses: { 200: updatesOverviewSchema },
  }),
} as const;
