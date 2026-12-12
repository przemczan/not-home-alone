import type { ByteRange } from "../storage/file-storage.ts";

/** What a `Range` header asks of a representation of a given size (RFC 9110, 14.2). */
export type RangeRequest =
  /** No range to serve: the header is absent, malformed or asks for several ranges. */
  | { readonly kind: "none" }
  | { readonly kind: "range"; readonly range: ByteRange }
  /** A well-formed single range wholly past the end, or an empty suffix. */
  | { readonly kind: "unsatisfiable" };

const NONE: RangeRequest = { kind: "none" };
const UNSATISFIABLE: RangeRequest = { kind: "unsatisfiable" };

/** One byte range: `a-b`, `a-` or `-n`, in the `bytes` unit whatever its case. */
const SINGLE_BYTE_RANGE = /^bytes=[ \t]*(\d*)-(\d*)[ \t]*$/i;

/**
 * The single byte range `header` asks of `size` bytes, its end clamped to the last byte. Only one
 * range is served: several, like anything malformed, are ignored so the whole file is sent, which
 * RFC 9110 allows a server to do.
 */
export function parseRange(header: string | undefined, size: number): RangeRequest {
  if (header === undefined) return NONE;
  const match = SINGLE_BYTE_RANGE.exec(header);
  if (match === null) return NONE;
  const [, first = "", last = ""] = match;
  if (first === "" && last === "") return NONE;

  if (first === "") {
    const suffixLength = Number(last);
    if (suffixLength === 0 || size === 0) return UNSATISFIABLE;
    return { kind: "range", range: { start: Math.max(0, size - suffixLength), end: size - 1 } };
  }
  const start = Number(first);
  const end = last === "" ? Number.POSITIVE_INFINITY : Number(last);
  if (start > end) return NONE;
  if (start >= size) return UNSATISFIABLE;
  return { kind: "range", range: { start, end: Math.min(end, size - 1) } };
}

/**
 * How two entity tags are compared (RFC 9110, 8.8.3.2): weak ignores the `W/` prefix, as
 * `If-None-Match` does; strong needs both tags strong, as `If-Range` does.
 */
export type EtagComparison = "weak" | "strong";

/** Whether `etag`, a strong tag such as `"abc"`, is one of the comma-separated `list`, or `*`. */
export function etagMatches(list: string, etag: string, comparison: EtagComparison): boolean {
  if (list.trim() === "*") return true;
  return list
    .split(",")
    .map((candidate) => candidate.trim())
    .some((candidate) => {
      const isWeak = candidate.startsWith("W/");
      if (isWeak && comparison === "strong") return false;
      return (isWeak ? candidate.slice(2) : candidate) === etag;
    });
}
