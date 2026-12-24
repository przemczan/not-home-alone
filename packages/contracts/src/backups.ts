import { z } from "zod";
import { defineRoute } from "./route.ts";

/** How the instance was installed, which decides the form of the commands an admin runs. */
export const installMethods = ["script", "container"] as const;
export type InstallMethod = (typeof installMethods)[number];

/** The `backup-failed` alert's contexts (docs/installation/decisions/0016-backup-alerts.md). */
export const backupFailedContexts = [
  "target-missing",
  "not-mounted",
  "not-writable",
  "out-of-space",
  "snapshot-failed",
] as const;
export type BackupFailedContext = (typeof backupFailedContexts)[number];

export const snapshotKinds = ["daily", "manual", "pre-update", "pre-restore"] as const;
export type SnapshotKind = (typeof snapshotKinds)[number];

export const archiveOutcomes = ["ok", "failed", "skipped"] as const;
export type ArchiveOutcome = (typeof archiveOutcomes)[number];

const snapshotKindSchema = z
  .enum(snapshotKinds)
  .describe(
    "Why the snapshot was taken: the daily run, by hand, before an update, or before a restore.",
  );

const bytesSchema = z.number().int().nonnegative();

const failingSchema = z
  .strictObject({
    context: z
      .enum(backupFailedContexts)
      .describe(
        "Why: the target folder is gone, its disk isn't mounted, it can't be written or is full, or the snapshot itself failed.",
      ),
    day: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .describe("The day it failed, `YYYY-MM-DD` in the family's time zone."),
  })
  .describe("The last daily backup failed: its snapshot, or its copy off the server.");

const lastSnapshotSchema = z
  .strictObject({
    at: z.iso.datetime().describe("When it was taken, or when it was tried."),
    kind: snapshotKindSchema,
    outcome: z.enum(["ok", "failed"]).describe("Whether it was taken."),
    reason: z.string().nullable().describe("Why it failed, in English; null when it was taken."),
    bytes: bytesSchema.nullable().describe("Its size in bytes; null when it failed."),
  })
  .describe("The last snapshot of any kind, or the last one tried.");

export const snapshotSchema = z
  .strictObject({
    name: z.string().describe("The snapshot folder's name, such as `daily-20261212T030000000Z`."),
    kind: snapshotKindSchema,
    takenAt: z.iso.datetime().describe("When it was taken."),
    path: z.string().describe("The snapshot folder on the server, which `restore` takes."),
    bytes: bytesSchema.describe("The database copy's size plus the stored files' it links."),
  })
  .describe("A snapshot kept on the server.");

export type Snapshot = z.infer<typeof snapshotSchema>;

const targetSchema = z
  .strictObject({
    folder: z.string().describe("The folder off the server, as `backup-target` set it."),
    freeBytes: bytesSchema.nullable().describe("Its free space; null when it can't be read."),
  })
  .describe("Where the daily copy off the server goes.");

const lastArchiveSchema = z
  .strictObject({
    at: z.iso.datetime().describe("When it was written, or tried."),
    outcome: z
      .enum(archiveOutcomes)
      .describe(
        "`ok` when written, `failed` when the write failed, `skipped` when the target couldn't take it.",
      ),
    reason: z
      .string()
      .nullable()
      .describe(
        "Why it failed or was skipped: a `backup-failed` context, or another reason in English; null when ok.",
      ),
  })
  .describe("The last copy off the server.");

const dataVolumeSchema = z
  .strictObject({
    freeBytes: bytesSchema.nullable().describe("Its free space now; null when it can't be read."),
    reserveBytes: bytesSchema.describe(
      "The free space uploads must leave, as Settings › Files sets it.",
    ),
  })
  .describe("The data volume, which holds the database, the stored files and the snapshots.");

export const backupStatusSchema = z
  .strictObject({
    installMethod: z
      .enum(installMethods)
      .describe(
        "How the instance was installed: by the install script, or as the container image.",
      ),
    failing: failingSchema.nullable().describe("Null while the daily backup works."),
    lastSnapshot: lastSnapshotSchema.nullable().describe("Null before the first snapshot."),
    nextRunAt: z.iso
      .datetime()
      .nullable()
      .describe("When the daily backup runs next; null when it isn't scheduled."),
    snapshots: z.array(snapshotSchema).describe("The snapshots kept on the server, newest first."),
    target: targetSchema.nullable().describe("Null when no folder off the server is set."),
    lastArchive: lastArchiveSchema
      .nullable()
      .describe("Null before the first copy off the server."),
    dataVolume: dataVolumeSchema,
  })
  .describe("Whether backups work: the last results, what is kept, and the free space.");

export type BackupStatus = z.infer<typeof backupStatusSchema>;

/** The newest is always kept: a pool of none would delete each backup as it is taken. */
export const KEPT_BACKUPS_MIN = 1;
/** A month of daily backups: Settings › Backups lists every kept snapshot and adds up its files. */
export const KEPT_BACKUPS_MAX = 30;

const keptBackupsSchema = z.number().int().min(KEPT_BACKUPS_MIN).max(KEPT_BACKUPS_MAX);

export const backupRetentionSchema = z
  .strictObject({
    dailyAndManual: keptBackupsSchema.describe(
      "How many `daily` and `manual` snapshots are kept, in one shared pool: 1 to 30.",
    ),
    preUpdate: keptBackupsSchema.describe("How many `pre-update` snapshots are kept: 1 to 30."),
    preRestore: keptBackupsSchema.describe("How many `pre-restore` snapshots are kept: 1 to 30."),
    archives: keptBackupsSchema.describe("How many copies off the server are kept: 1 to 30."),
  })
  .describe("How many of the newest backups of each kind are kept.");

export type BackupRetention = z.infer<typeof backupRetentionSchema>;

/** Settings › Backups (docs/installation/decisions/0015-backups-screen.md). */
export const backupsRoutes = {
  getBackups: defineRoute({
    method: "get",
    path: "/api/v1/settings/backups",
    operationId: "getBackups",
    description:
      "Answers whether backups work: the failing daily backup, the last snapshot, the next run, the kept snapshots, the folder off the server and the free space. Admins only.",
    access: "admin",
    responses: { 200: backupStatusSchema },
  }),
  takeBackup: defineRoute({
    method: "post",
    path: "/api/v1/settings/backups/snapshots",
    operationId: "takeBackup",
    description:
      "Takes a `manual` snapshot on the server and answers once it is taken; `backup-busy` while another backup runs, `backup-failed` when it fails. Admins only.",
    access: "admin",
    responses: {
      201: backupStatusSchema.describe("The backups as they are now, the new snapshot listed."),
    },
  }),
  getBackupRetention: defineRoute({
    method: "get",
    path: "/api/v1/settings/backups/retention",
    operationId: "getBackupRetention",
    description: "Answers how many backups of each kind are kept. Admins only.",
    access: "admin",
    responses: { 200: backupRetentionSchema },
  }),
  changeBackupRetention: defineRoute({
    method: "put",
    path: "/api/v1/settings/backups/retention",
    operationId: "changeBackupRetention",
    description:
      "Changes how many backups of each kind are kept; the next backup removes the oldest ones past the new counts. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { body: backupRetentionSchema.describe("The new counts, all at once.") },
    responses: { 200: backupRetentionSchema.describe("The counts as they are now.") },
  }),
} as const;
