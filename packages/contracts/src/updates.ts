import { z } from "zod";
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
  "wrong-architecture",
  "unsafe-archive",
  "backup-failed",
  "install-failed",
  "start-failed",
  "unhealthy",
  "rollback-failed",
] as const;
export type UpdateRunReason = (typeof updateRunReasons)[number];

/** A release's version as it is tagged: X.Y.Z with no leading zeros. */
export const releaseVersionSchema = z
  .string()
  .regex(/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/)
  .describe("A release's version, `X.Y.Z`, such as `1.4.0`.");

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

/** Settings › Updates' install (docs/installation/decisions/0014-updates-screen.md). */
export const updatesRoutes = {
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
      "Starts installing a newer release: the server downloads it, checks its signature, and the helper service backs up, installs and restarts, rolling back on failure. Answers at once; `GET /api/v1/updates/run` follows the run. `update-in-progress` while a run is active, `update-not-newer` for a release not newer than the one running, `updates-unavailable` when updates from Settings are off or unsupported. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { body: installUpdateSchema },
    responses: { 202: updatesSchema.describe("The new run, downloading.") },
  }),
} as const;
