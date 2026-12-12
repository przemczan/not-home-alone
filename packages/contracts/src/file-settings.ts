import { z } from "zod";
import { defineRoute } from "./route.ts";

// Binary units throughout, written "MB" and "GB" as the docs write them: the 100 MB default is
// 104,857,600 bytes (docs/chat/decisions/0003-file-size-and-free-space-reserve.md).
export const MIB = 1024 * 1024;
export const GIB = 1024 * MIB;

/** Below 1 MB, phone photos fail; 10 GB is 100 times the default, and tus streams to disk. */
export const FILE_SIZE_LIMIT_MIN_BYTES = MIB;
export const FILE_SIZE_LIMIT_MAX_BYTES = 10 * GIB;
/** The minimum keeps room for the database, snapshots and backups; the maximum only catches typos. */
export const FREE_SPACE_RESERVE_MIN_BYTES = 512 * MIB;
export const FREE_SPACE_RESERVE_MAX_BYTES = 1024 * GIB;

const sizeLimitBytesSchema = z
  .number()
  .int()
  .min(FILE_SIZE_LIMIT_MIN_BYTES)
  .max(FILE_SIZE_LIMIT_MAX_BYTES)
  .describe("The largest file a member may upload, in bytes: 1 MB to 10 GB, binary units.");

const freeSpaceReserveBytesSchema = z
  .number()
  .int()
  .min(FREE_SPACE_RESERVE_MIN_BYTES)
  .max(FREE_SPACE_RESERVE_MAX_BYTES)
  .describe(
    "The free space uploads must leave on the data volume, in bytes: 512 MB to 1 TB, binary units.",
  );

const fileSettingsValuesSchema = z.strictObject({
  sizeLimitBytes: sizeLimitBytesSchema,
  freeSpaceReserveBytes: freeSpaceReserveBytesSchema,
});

export type FileSettingsChange = z.infer<typeof fileSettingsValuesSchema>;

export const fileSettingsSchema = fileSettingsValuesSchema
  .extend({
    freeSpaceBytes: z
      .number()
      .int()
      .nonnegative()
      .nullable()
      .describe("The data volume's free space now, in bytes; null when it can't be read."),
  })
  .describe("The instance's limits on uploads, with the data volume's free space now.");

export type FileSettings = z.infer<typeof fileSettingsSchema>;

/** Reading and changing the file size limit and free-space reserve (chat decision 0003). */
export const fileSettingsRoutes = {
  getFileSettings: defineRoute({
    method: "get",
    path: "/api/v1/settings/files",
    operationId: "getFileSettings",
    description:
      "Answers the file size limit, the free-space reserve and the data volume's free space now. Admins only.",
    access: "admin",
    responses: { 200: fileSettingsSchema },
  }),
  changeFileSettings: defineRoute({
    method: "put",
    path: "/api/v1/settings/files",
    operationId: "changeFileSettings",
    description:
      "Changes the file size limit and the free-space reserve; the next upload uses them, with no restart. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: {
      body: fileSettingsValuesSchema.describe("The new limit and reserve, both at once."),
    },
    responses: { 200: fileSettingsSchema.describe("The settings as they are now.") },
  }),
} as const;
