import { z } from "zod";
import { defineRoute, noContent } from "./route.ts";

/** The one tus version served (https://tus.io/protocols/resumable-upload, 1.0.0). */
export const TUS_VERSION = "1.0.0";

/** The media type of an upload's chunk, as tus 1.0.0 names it. */
export const UPLOAD_CHUNK_MEDIA_TYPE = "application/offset+octet-stream";

/** The path every upload route is under. */
export const UPLOADS_PATH = "/api/v1/uploads";

/** A byte count in a header: a whole number, no sign, no leading zeros. */
const byteCountHeader = z
  .string()
  .regex(/^(?:0|[1-9][0-9]{0,15})$/)
  .transform(Number)
  .pipe(z.number().int().max(Number.MAX_SAFE_INTEGER));

const tusResumableHeader = z
  .literal(TUS_VERSION)
  .describe("The tus version the client speaks; anything else is `tus-version-unsupported`.");

const uploadIdParams = z.strictObject({
  uploadId: z.string().max(64).describe("The upload's id, from the `Location` it was created at."),
});

const uploadOffset = z.number().int().min(0).describe("How many bytes the upload holds so far.");
const uploadLength = z.number().int().min(0).describe("How many bytes the whole upload has.");
const uploadExpires = z
  .string()
  .describe("When an unfinished upload is forgotten, as an HTTP date; 24 hours after its start.");
const uploadFileId = z
  .uuid()
  .describe("The stored file's id, once the upload is finished; other routes refer to it.");

/**
 * Resumable uploads over tus 1.0.0 with its creation, termination and expiration extensions
 * (docs/architecture/decisions/0008-file-storage.md): a finished upload becomes a write-once file.
 * Every answer under `/api/v1/uploads`, problems included, carries `Tus-Resumable: 1.0.0`.
 */
export const uploadsRoutes = {
  createUpload: defineRoute({
    method: "post",
    path: UPLOADS_PATH,
    operationId: "createUpload",
    description:
      "Starts an upload of `Upload-Length` bytes (tus creation). Refused with `upload-too-large` over the instance's file size limit, which `Tus-Max-Size` gives in bytes, and with `storage-nearly-full` when it would take the free space under the reserve.",
    access: "member",
    request: {
      headers: z.object({
        "tus-resumable": tusResumableHeader,
        "upload-length": byteCountHeader.describe("How many bytes the whole file has."),
        "upload-metadata": z
          .string()
          .max(4096)
          .optional()
          .describe(
            "Comma-separated `key base64value` pairs: `filename` (or `name`) and `filetype` (or `type`).",
          ),
      }),
    },
    responses: { 201: noContent("The upload is created; `Location` is where to send its bytes.") },
    responseHeaders: {
      201: z.object({
        location: z.string().describe("The upload's address, such as `/api/v1/uploads/<id>`."),
        "upload-expires": uploadExpires,
      }),
    },
    problemHeaders: {
      413: z.object({
        "tus-max-size": z
          .number()
          .int()
          .min(0)
          .describe(
            "The instance's file size limit in bytes, on `upload-too-large`: members can't read the file settings, so a client names the limit from this.",
          ),
      }),
    },
  }),
  getUploadOffset: defineRoute({
    method: "head",
    path: `${UPLOADS_PATH}/:uploadId`,
    operationId: "getUploadOffset",
    description:
      "Tells how many bytes the caller's upload holds, to resume it from there (tus core). An unknown upload, or another member's, is `not-found`; an expired one is `upload-expired`.",
    access: "member",
    request: {
      params: uploadIdParams,
      headers: z.object({ "tus-resumable": tusResumableHeader }),
    },
    responses: { 200: noContent("Where the upload stands, in the headers.") },
    responseHeaders: {
      200: z.object({
        "upload-offset": uploadOffset,
        "upload-length": uploadLength,
        "upload-expires": uploadExpires,
        "cache-control": z
          .literal("no-store")
          .describe("Never cached, as the upload's offset changes with every chunk."),
        "upload-file-id": uploadFileId.optional(),
      }),
    },
  }),
  appendToUpload: defineRoute({
    method: "patch",
    path: `${UPLOADS_PATH}/:uploadId`,
    operationId: "appendToUpload",
    description:
      "Appends bytes to the caller's upload at `Upload-Offset` (tus core); the chunk that completes it stores the file and answers its id in `Upload-File-Id`. Refused with `upload-offset-mismatch` at another offset, with `upload-too-large` past the declared length (the upload is then discarded), and with `storage-nearly-full` under the reserve.",
    access: "member",
    request: {
      params: uploadIdParams,
      headers: z.object({
        "tus-resumable": tusResumableHeader,
        "upload-offset": byteCountHeader.describe(
          "Where this chunk starts: the offset HEAD gives.",
        ),
        "content-length": byteCountHeader.optional().describe("The chunk's size, when known."),
      }),
      stream: {
        mediaType: UPLOAD_CHUNK_MEDIA_TYPE,
        description: "The upload's bytes from `Upload-Offset` on.",
      },
    },
    responses: { 204: noContent("The bytes are stored; `Upload-Offset` is the new offset.") },
    responseHeaders: {
      204: z.object({
        "upload-offset": uploadOffset,
        "upload-expires": uploadExpires,
        "upload-file-id": uploadFileId.optional(),
      }),
    },
  }),
  cancelUpload: defineRoute({
    method: "delete",
    path: `${UPLOADS_PATH}/:uploadId`,
    operationId: "cancelUpload",
    description:
      "Cancels the caller's upload (tus termination): an unfinished upload's bytes are discarded. A finished upload's file stays; the module using it deletes it.",
    access: "member",
    request: {
      params: uploadIdParams,
      headers: z.object({ "tus-resumable": tusResumableHeader }),
    },
    responses: { 204: noContent("The upload is gone.") },
  }),
} as const;
