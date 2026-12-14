import type { Readable } from "node:stream";

/** A file to prepare: one a member sent, read from the storage port. */
export interface MediaSource {
  /** The name the member gave it, such as `IMG_0042.HEIC`. */
  readonly name: string;
  /** Opens its bytes; called once. */
  open(): Promise<Readable>;
}

/** A file the server made, handed to the caller's `store` once; its bytes are gone after. */
export interface MediaFile {
  readonly name: string;
  readonly mediaType: string;
  /** Opens its bytes; called once, from inside `store`. */
  open(): Readable;
}

/** The WebP copies made of an image or a video's poster frame. */
export interface MediaCopies<Stored> {
  /** At most {@link THUMBNAIL_SIZE} px on its long side. */
  readonly thumbnail: Stored;
  /** At most {@link DISPLAY_SIZE} px on its long side. */
  readonly display: Stored;
  /** The upright original's size, or the poster frame's for a video, in pixels. */
  readonly width: number;
  readonly height: number;
}

/**
 * What became of a file (docs/chat/decisions/0004, 0008, 0009):
 * - `plain`: kept as sent, with its metadata: a format the server doesn't handle, one it can't
 *   decode, an image over the pixel limit, or video and HEIC while ffmpeg is missing;
 * - `image`: the original stored upright without metadata but its colour profile, with copies;
 * - `video`: the original stripped by stream copy, with copies of its poster frame, or none when
 *   no poster could be made.
 */
export type PreparedMedia<Stored> =
  | { readonly kind: "plain" }
  | { readonly kind: "image"; readonly original: Stored; readonly copies: MediaCopies<Stored> }
  | {
      readonly kind: "video";
      readonly original: Stored;
      readonly copies: MediaCopies<Stored> | null;
    };

/** The long side of a thumbnail, in pixels. */
export const THUMBNAIL_SIZE = 400;
/** The long side of a display copy and of a video's poster frame, in pixels. */
export const DISPLAY_SIZE = 1600;

/**
 * Images and video for modules (docs/chat/decisions/0004-image-copies-without-metadata.md,
 * 0008-video-stripped-and-posters-with-ffmpeg.md, 0009-heic-decoded-by-ffmpeg.md): one file at a
 * time over the whole server, avatars included, so the 2 GB server stays flat.
 */
export interface ModuleMedia {
  /**
   * Prepares one file, holding the server's one media slot for the whole job, and hands each file
   * it made to `store`, whose answers it returns in their places. Never throws for the file's
   * content: what it can't prepare is `plain`. Throws `MediaProcessingBusy` when the slot stayed
   * taken past the queue timeout, and whatever `store` throws; the caller removes what `store`
   * stored before that.
   */
  prepare<Stored>(
    source: MediaSource,
    store: (file: MediaFile) => Promise<Stored>,
  ): Promise<PreparedMedia<Stored>>;
}
