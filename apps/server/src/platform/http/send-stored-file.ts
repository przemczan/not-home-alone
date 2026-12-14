import type { Readable } from "node:stream";
import { problemTypes } from "@nothomealone/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ByteRange, StoredFile } from "../storage/file-storage.ts";
import { etagMatches, parseRange, type RangeRequest } from "./byte-range.ts";
import { HttpProblem } from "./problems.ts";

/**
 * Kept by the browser alone and checked again before each use, never `immutable`: a cached file
 * must not stay readable on a shared device after sign-out, and a recheck costs only a 304.
 */
const CACHE_CONTROL = "private, no-cache";

const FALLBACK_MEDIA_TYPE = "application/octet-stream";

/** One entity tag, weak or strong (RFC 9110, 8.8.3). */
const SINGLE_ENTITY_TAG = /^(?:W\/)?"[^",]*"$/;

/** A bare `type/subtype` of RFC 9110 tokens, with no parameters. */
const MEDIA_TYPE = /^[!#$%&'*+.^_`|~0-9a-z-]+\/[!#$%&'*+.^_`|~0-9a-z-]+$/i;

/**
 * Media types a browser shows in its own viewer rather than running as a page; SVG can hold
 * scripts, so it is downloaded like any other file.
 */
function opensInline(mediaType: string): boolean {
  if (mediaType === "image/svg+xml") return false;
  return /^(?:image|audio|video)\//.test(mediaType) || mediaType === "application/pdf";
}

/** Opens the file's bytes, or the range of them; `undefined` when the file is gone. */
export type OpenStoredFile = (range?: ByteRange) => Promise<Readable | undefined>;

/** How the browser is told to treat the file: by its type, or always as a download. */
export type Disposition = "by-type" | "attachment";

export interface SendStoredFileOptions {
  /** `attachment` for a module whose files must never open inline, such as chat's; `by-type` when left out. */
  readonly disposition?: Disposition;
}

/**
 * Answers a stored file in RFC 9110's order: a matching `If-None-Match` is 304; a single `Range`,
 * when `If-Range` is absent or matches strongly, is 206, or 416 past the end; anything else is
 * the whole file. The file's id is its strong ETag, as a stored file never changes. HEAD answers
 * the same headers without opening the file; GET streams it, never reading it whole.
 */
export async function sendStoredFile(
  request: FastifyRequest,
  reply: FastifyReply,
  file: StoredFile,
  open: OpenStoredFile,
  options: SendStoredFileOptions = {},
): Promise<FastifyReply> {
  const etag = `"${file.id}"`;
  const validators = { etag, "accept-ranges": "bytes", "cache-control": CACHE_CONTROL };
  const ifNoneMatch = request.headers["if-none-match"];
  if (ifNoneMatch !== undefined && etagMatches(ifNoneMatch, etag, "weak")) {
    return reply.code(304).headers(validators).send();
  }

  const range = requestedRange(request, etag, file.size);
  if (range.kind === "unsatisfiable") {
    throw new HttpProblem(416, problemTypes.rangeNotSatisfiable, {
      detail: `The file has ${String(file.size)} bytes.`,
      headers: { "content-range": `bytes */${String(file.size)}` },
    });
  }
  const slice = range.kind === "range" ? range.range : undefined;

  let body: Readable | undefined;
  if (request.method !== "HEAD") {
    body = await open(slice);
    if (body === undefined) {
      request.log.error({ fileId: file.id }, "A stored file's row has no file");
      throw new HttpProblem(404, problemTypes.notFound);
    }
  }

  void reply
    .code(slice === undefined ? 200 : 206)
    .headers(validators)
    .headers({
      "content-type": contentType(file.mediaType),
      "content-disposition": contentDisposition(file.name, file.mediaType, options.disposition),
      "content-length": String(slice === undefined ? file.size : slice.end - slice.start + 1),
      ...(slice === undefined
        ? {}
        : {
            "content-range": `bytes ${String(slice.start)}-${String(slice.end)}/${String(file.size)}`,
          }),
    });
  return body === undefined ? reply.send() : reply.send(body);
}

/** The range to serve: none when `If-Range` names another, weak or dated version. */
function requestedRange(request: FastifyRequest, etag: string, size: number): RangeRequest {
  const ifRange = request.headers["if-range"];
  if (ifRange === undefined) return parseRange(request.headers.range, size);
  // If-Range holds one tag or a date, never a list nor `*`.
  const matches =
    typeof ifRange === "string" &&
    SINGLE_ENTITY_TAG.test(ifRange.trim()) &&
    etagMatches(ifRange, etag, "strong");
  return matches ? parseRange(request.headers.range, size) : { kind: "none" };
}

/** The file's media type when it is a bare `type/subtype`, else plain bytes. */
export function contentType(mediaType: string): string {
  return MEDIA_TYPE.test(mediaType) ? mediaType.toLowerCase() : FALLBACK_MEDIA_TYPE;
}

/**
 * `inline` for what a browser shows safely itself, `attachment` otherwise or when forced, with the
 * name as an ASCII `filename` for old clients and in full as RFC 5987 `filename*`.
 */
export function contentDisposition(
  name: string,
  mediaType: string,
  forced: Disposition = "by-type",
): string {
  const disposition =
    forced === "by-type" && opensInline(contentType(mediaType)) ? "inline" : "attachment";
  const asciiName = name.replaceAll(/[^\x20-\x7e]|["\\%]/g, "_");
  return `${disposition}; filename="${asciiName}"; filename*=UTF-8''${rfc5987Encoded(name)}`;
}

/** Percent-encodes every byte but RFC 5987's `attr-char`s. */
function rfc5987Encoded(value: string): string {
  return encodeURIComponent(value).replaceAll(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}
