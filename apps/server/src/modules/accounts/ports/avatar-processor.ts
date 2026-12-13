import type { Readable } from "node:stream";

/** The largest photo an avatar is made from: 40 megapixels, which a 2 GB server decodes safely. */
export const AVATAR_MAX_PIXELS = 40_000_000;

/** The side of the square avatar, in pixels. */
export const AVATAR_SIZE = 512;

/** The formats an avatar is made from; HEIC isn't one, as libvips' prebuilt binaries can't read it. */
export const avatarSourceFormats = ["jpeg", "png", "webp"] as const;
export type AvatarSourceFormat = (typeof avatarSourceFormats)[number];

/** What a photo's bytes really are, as the decoder reads them, before it is decoded whole. */
export interface AvatarSourceInfo {
  /** The format the bytes are in; `other` for any the avatar isn't made from. */
  readonly format: AvatarSourceFormat | "other";
  /** Width times height. */
  readonly pixels: number;
}

/** Thrown when an image had to wait too long for its turn; the caller tries again later. */
export class ImageProcessingBusy extends Error {
  override readonly name = "ImageProcessingBusy";
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super("The server is busy with other images.");
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** Thrown when the decoder can't read the photo's bytes, though they looked like an image. */
export class UnreadableImage extends Error {
  override readonly name = "UnreadableImage";
}

/**
 * Makes avatars from photos (docs/accounts-and-access/decisions/0013-profile-and-avatar.md,
 * docs/chat/decisions/0004-image-copies-without-metadata.md): one image at a time, so the 2 GB
 * server stays flat. Each call may throw {@link ImageProcessingBusy}.
 */
export interface AvatarProcessor {
  /** The photo's format and size, or `undefined` when the bytes aren't an image it can read. */
  inspect(source: Readable): Promise<AvatarSourceInfo | undefined>;
  /**
   * The avatar: the photo turned upright, cropped to its centre square, {@link AVATAR_SIZE} px
   * square, as WebP without any metadata, such as its location. Throws {@link UnreadableImage}
   * when the bytes can't be decoded.
   */
  process(source: Readable): Promise<Buffer>;
}
