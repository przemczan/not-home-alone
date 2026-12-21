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

/** The step a run is at, or ended at: the app downloads, the helper does the rest. */
export const updateRunSteps = [
  "downloading",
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

/**
 * A release's version as it is tagged: X.Y.Z with no leading zeros, and for a beta a SemVer
 * pre-release part, as the update helper's `isVersion` takes it.
 */
export const releaseVersionSchema = z
  .string()
  .regex(
    /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-(?:0|[1-9]\d{0,8}|\d*[A-Za-z-][0-9A-Za-z-]{0,19})(?:\.(?:0|[1-9]\d{0,8}|\d*[A-Za-z-][0-9A-Za-z-]{0,19})){0,3})?$/,
  )
  .describe("A release's version, `X.Y.Z`, such as `1.4.0`, or a beta's, such as `1.4.0-beta.1`.");

export const updateRunSchema = z
  .strictObject({
    requestId: z.uuid().describe("The run's id."),
    fromVersion: releaseVersionSchema.describe("The version running when the run was asked for."),
    toVersion: releaseVersionSchema.describe("The version the run installs."),
    state: z
      .enum(updateRunStates)
      .describe(
        "`running`, or how it ended: `succeeded`, `rolled-back` to the version before, `failed` before anything changed, or `interrupted`, which `sudo nothomealone update-recover` finishes.",
      ),
    step: z
      .enum(updateRunSteps)
      .describe(
        "The step it is at, or the step it ended at; the server restarts while `restarting`.",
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
    version: releaseVersionSchema.describe("The release to install; newer than the one running."),
  })
  .describe("The release to install.");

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
    check: releaseCheckSchema,
    latest: releaseSchema
      .nullable()
      .describe(
        "The latest release the last good check found; null before one, or when there is none.",
      ),
    newer: z.boolean().describe("Whether the latest release is newer than the one running."),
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
      "Asks GitHub for the latest release now and answers the overview; a failed check still answers 200, with the failure. Once a minute and 10 times an hour per instance: `rate-limited` with `Retry-After` beyond that. `release-check-off` under `UPDATE_CHECK=false`. Admins only.",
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
      "Starts installing the latest release: the server downloads it, checks its signature, and the helper service backs up, installs and restarts, rolling back on failure. Answers at once; `GET /api/v1/updates/run` follows the run. `update-in-progress` while a run is active, `update-not-latest` for any release but the latest the check found, `update-not-newer` for a release not newer than the one running, `updates-unavailable` when updates from Settings are off or unsupported. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { body: installUpdateSchema },
    responses: { 202: updatesSchema.describe("The new run, downloading.") },
  }),
} as const;
