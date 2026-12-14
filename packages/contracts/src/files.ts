import { z } from "zod";
import { binary, defineRoute, noContent } from "./route.ts";

const etagHeader = z.string().describe("The file's strong ETag: its id, quoted.");
const acceptRangesHeader = z
  .literal("bytes")
  .describe("The file answers single byte ranges of a `Range` header.");
const cacheControlHeader = z
  .literal("private, no-cache")
  .describe("Kept by the browser alone, and checked again before each use.");

/** The headers every answer with the file's bytes carries, its `Content-Disposition` as described. */
function fileHeaders(contentDisposition: string) {
  return z.object({
    etag: etagHeader,
    "accept-ranges": acceptRangesHeader,
    "cache-control": cacheControlHeader,
    "content-length": z.number().int().min(0).describe("How many bytes the answer holds."),
    "content-disposition": z.string().describe(contentDisposition),
  });
}

/** The conditional and range headers a download takes. */
export const storedFileRequestHeaders = z.object({
  range: z
    .string()
    .optional()
    .describe("One byte range, as `bytes=<start>-<end>`, `bytes=<start>-` or `bytes=-<n>`."),
  "if-none-match": z
    .string()
    .optional()
    .describe("ETags of copies the caller holds, or `*`; one matching answers 304."),
  "if-range": z
    .string()
    .optional()
    .describe("The ETag the caller's partial copy has; `Range` applies only if it matches."),
});

/** What a download answers: the file, a range of it, or 304, each with its headers. */
export function storedFileResponses(contentDisposition: string) {
  const headers = fileHeaders(contentDisposition);
  return {
    responses: {
      200: binary({ mediaType: "*/*", description: "The whole file." }),
      206: binary({ mediaType: "*/*", description: "The requested range of the file." }),
      304: noContent("The caller's copy is the file."),
    },
    responseHeaders: {
      200: headers,
      206: headers.extend({
        "content-range": z
          .string()
          .describe("The slice and the file's size, as `bytes <start>-<end>/<size>`."),
      }),
      304: z.object({
        etag: etagHeader,
        "accept-ranges": acceptRangesHeader,
        "cache-control": cacheControlHeader,
      }),
    },
  } as const;
}

/** How a download streams, for a route's description. */
export const STORED_FILE_DOWNLOAD_DESCRIPTION =
  "HEAD answers the same headers without the bytes. A single `Range` of bytes answers 206 with that slice, one past the file's end `range-not-satisfiable`, and several ranges or a malformed header the whole file. The ETag is the file's id, as files never change: `If-None-Match` answers 304, and `If-Range` with another or a weak ETag, or a date, answers the whole file.";

/**
 * Downloads of stored files (docs/architecture/decisions/0008-file-storage.md): streamed, with
 * single byte ranges so media can seek and downloads resume.
 */
export const filesRoutes = {
  download: defineRoute({
    method: "get",
    path: "/api/v1/files/:fileId",
    operationId: "downloadFile",
    description: `Streams a stored file of the caller's family that no module owns, such as an avatar; a module's files download through its own route. ${STORED_FILE_DOWNLOAD_DESCRIPTION} A file of another family, or one a module owns, is \`not-found\`, as an unknown one is.`,
    access: "member",
    request: {
      params: z.strictObject({ fileId: z.uuid().describe("The stored file's id.") }),
      headers: storedFileRequestHeaders,
    },
    ...storedFileResponses(
      "`inline` for images, audio, video and PDF, `attachment` otherwise, with the file's name as `filename` and RFC 5987 `filename*`.",
    ),
  }),
} as const;
