import type { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import sharp from "sharp";
import {
  AVATAR_MAX_PIXELS,
  AVATAR_SIZE,
  avatarSourceFormats,
  ImageProcessingBusy,
  UnreadableImage,
  type AvatarProcessor,
  type AvatarSourceFormat,
  type AvatarSourceInfo,
} from "../../ports/avatar-processor.ts";
import { ConcurrencyLimit } from "../concurrency-limit.ts";

/** How long an image waits for the one before it; a member's photo takes a second or two. */
export const IMAGE_QUEUE_TIMEOUT_MS = 30_000;

/**
 * Avatars with sharp (libvips), as docs/chat/decisions/0004-image-copies-without-metadata.md has
 * images made: one image at a time, on one libvips thread, with its cache off, so the 2 GB server
 * stays flat. The photo is read into memory whole, as sharp does with a stream anyway; the upload
 * size limit bounds it.
 */
export class SharpAvatarProcessor implements AvatarProcessor {
  readonly #limit: ConcurrencyLimit;

  constructor(
    limit = new ConcurrencyLimit(
      1,
      IMAGE_QUEUE_TIMEOUT_MS,
      (retryAfterSeconds) => new ImageProcessingBusy(retryAfterSeconds),
    ),
  ) {
    this.#limit = limit;
    // Both are process-wide; no other code of the server uses sharp.
    sharp.cache(false);
    sharp.concurrency(1);
  }

  inspect(source: Readable): Promise<AvatarSourceInfo | undefined> {
    return this.#limit.run(async () => {
      const input = await buffer(source);
      // Reads the header alone, so a photo too large to decode is still measured.
      const metadata = await sharp(input, { limitInputPixels: false })
        .metadata()
        .catch(() => undefined);
      if (metadata === undefined) return undefined;
      return { format: sourceFormat(metadata.format), pixels: metadata.width * metadata.height };
    });
  }

  process(source: Readable): Promise<Buffer> {
    return this.#limit.run(async () => {
      const input = await buffer(source);
      try {
        // sharp keeps no metadata (EXIF, XMP, IPTC, the ICC profile) unless asked to: the colours
        // are converted to sRGB, which a WebP without a profile is read as.
        return await sharp(input, { limitInputPixels: AVATAR_MAX_PIXELS })
          .autoOrient()
          .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover", position: "centre" })
          .webp()
          .toBuffer();
      } catch (error) {
        throw new UnreadableImage("The photo can't be decoded", { cause: error });
      }
    });
  }
}

function sourceFormat(format: string): AvatarSourceFormat | "other" {
  return avatarSourceFormats.find((each) => each === format) ?? "other";
}
