/** How a file shows in a message; the contracts' `ChatFileKind`, which the HTTP adapter maps to. */
export type FileKind = "image" | "video" | "audio" | "file";

/**
 * How a file shows in a message, by the media type its uploader declared
 * (docs/chat/decisions/0002-any-file-type.md): video and audio play in the page, and everything
 * else is a download. Images are a download too until they have copies made on the server, as the
 * original's own bytes are never shown inline; so this never answers `image` yet.
 */
export function fileKindOf(mediaType: string): FileKind {
  const type = mediaType.trim().toLowerCase();
  if (/^video\/[^/\s]+$/.test(type)) return "video";
  if (/^audio\/[^/\s]+$/.test(type)) return "audio";
  return "file";
}
