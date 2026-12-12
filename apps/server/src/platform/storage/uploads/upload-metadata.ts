/** The details a tus client sends of the file in `Upload-Metadata`, with defaults filled in. */
export interface UploadMetadata {
  /** A base name of at most {@link FILE_NAME_MAX_LENGTH} characters, such as `receipt.pdf`. */
  readonly fileName: string;
  readonly mediaType: string;
}

export const FILE_NAME_MAX_LENGTH = 255;
const DEFAULT_FILE_NAME = "file";
const DEFAULT_MEDIA_TYPE = "application/octet-stream";

/** Thrown for `Upload-Metadata` that isn't comma-separated `key base64value` pairs. */
export class InvalidUploadMetadataError extends Error {
  override readonly name = "InvalidUploadMetadataError";
}

const KEY_PATTERN = /^[^\s,]+$/;
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
/** A media type's syntax (RFC 9110, 8.3.1): `type/subtype` with optional parameters. */
const TOKEN = "[!#$%&'*+.^_`|~0-9A-Za-z-]+";
const MEDIA_TYPE_PATTERN = new RegExp(
  `^${TOKEN}/${TOKEN}(?:[ \\t]*;[ \\t]*${TOKEN}=(?:${TOKEN}|"[^"\\\\]*"))*$`,
);
const MEDIA_TYPE_MAX_LENGTH = 255;
// oxlint-disable-next-line no-control-regex -- control characters are what it finds, to remove them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;

/**
 * Reads tus `Upload-Metadata` (tus 1.0.0, Creation): `filename` (or `name`) and `filetype` (or
 * `type`); other keys are ignored.
 */
export function parseUploadMetadata(header: string | undefined): UploadMetadata {
  const values = header === undefined ? new Map<string, string>() : metadataPairs(header);
  const name = values.get("filename") ?? values.get("name");
  const type = values.get("filetype") ?? values.get("type");
  return {
    fileName: baseNameOf(name ?? ""),
    mediaType:
      type !== undefined && type.length <= MEDIA_TYPE_MAX_LENGTH && MEDIA_TYPE_PATTERN.test(type)
        ? type
        : DEFAULT_MEDIA_TYPE,
  };
}

function metadataPairs(header: string): Map<string, string> {
  const values = new Map<string, string>();
  if (header.trim() === "") return values;
  for (const pair of header.split(",")) {
    const [key = "", encoded = "", ...rest] = pair.trim().split(" ");
    if (!KEY_PATTERN.test(key) || rest.length > 0 || values.has(key)) {
      throw new InvalidUploadMetadataError(
        "Upload-Metadata must be unique `key base64value` pairs",
      );
    }
    if (!BASE64_PATTERN.test(encoded)) {
      throw new InvalidUploadMetadataError(`The value of ${key} in Upload-Metadata isn't base64`);
    }
    values.set(key, Buffer.from(encoded, "base64").toString("utf8"));
  }
  return values;
}

/**
 * The last part of a path a client sent, without control characters, cut to
 * {@link FILE_NAME_MAX_LENGTH} characters; `file` when nothing is left.
 */
function baseNameOf(name: string): string {
  const cleaned = (name.split(/[/\\]/).at(-1) ?? "").replaceAll(CONTROL_CHARACTERS, "").trim();
  const baseName = Array.from(cleaned).slice(0, FILE_NAME_MAX_LENGTH).join("");
  return baseName === "" || baseName === "." || baseName === ".." ? DEFAULT_FILE_NAME : baseName;
}
