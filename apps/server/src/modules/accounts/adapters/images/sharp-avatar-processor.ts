import type { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import type { ConcurrencyLimit } from "../../../../platform/concurrency-limit.ts";
import type { SharpImages } from "../../../../platform/media/index.ts";
import {
  AVATAR_MAX_PIXELS,
  AVATAR_SIZE,
  avatarSourceFormats,
  UnreadableImage,
  type AvatarProcessor,
  type AvatarSourceFormat,
  type AvatarSourceInfo,
} from "../../ports/avatar-processor.ts";

/**
 * Avatars with the platform's sharp, as docs/chat/decisions/0004-image-copies-without-metadata.md
 * has images made: in the server's one media slot, which chat's images and videos take too, so the
 * 2 GB server stays flat. The photo is read into memory whole, as sharp does with a stream anyway;
 * the upload size limit bounds it.
 */
export class SharpAvatarProcessor implements AvatarProcessor {
  readonly #limit: ConcurrencyLimit;
  readonly #images: SharpImages;

  /** `limit` is the server's media slot, which fails a long wait with `MediaProcessingBusy`. */
  constructor(limit: ConcurrencyLimit, images: SharpImages) {
    this.#limit = limit;
    this.#images = images;
  }

  inspect(source: Readable): Promise<AvatarSourceInfo | undefined> {
    return this.#limit.run(async () => {
      const metadata = await this.#images.metadata(await buffer(source));
      if (metadata === undefined) return undefined;
      return { format: sourceFormat(metadata.format), pixels: metadata.width * metadata.height };
    });
  }

  process(source: Readable): Promise<Buffer> {
    return this.#limit.run(async () => {
      const input = await buffer(source);
      try {
        return await this.#images.avatar(input, AVATAR_SIZE, AVATAR_MAX_PIXELS);
      } catch (error) {
        throw new UnreadableImage("The photo can't be decoded", { cause: error });
      }
    });
  }
}

function sourceFormat(format: string): AvatarSourceFormat | "other" {
  return avatarSourceFormats.find((each) => each === format) ?? "other";
}
