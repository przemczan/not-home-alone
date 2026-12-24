import type { MessageFile } from "./message.ts";

/** How a file shows in a message; the contracts' `ChatFileKind`, which the HTTP adapter maps to. */
export type FileKind = "image" | "video" | "audio" | "file";

/**
 * The two groups a conversation's files show in, by their kind: `image` and `video`, or `audio` and
 * `file`; the contracts' `ChatFileGroup`.
 */
export type FileGroup = "photos-and-videos" | "other-files";

/**
 * How a file shows in a message (docs/chat/decisions/0002-any-file-type.md, 0004): video and audio
 * play in the page, by their media type, a video with a poster or without; an image shows its
 * copies, so it is `image` only when the server made them, from what the server made rather than
 * the media type alone, as the original's own bytes are never shown inline. Everything else,
 * an image the server couldn't prepare included, is a download.
 */
export function fileKindOf(file: Pick<MessageFile, "mediaType" | "copies">): FileKind {
  const type = file.mediaType.trim().toLowerCase();
  if (/^video\/[^/\s]+$/.test(type)) return "video";
  if (/^audio\/[^/\s]+$/.test(type)) return "audio";
  if (file.copies !== null) return "image";
  return "file";
}
