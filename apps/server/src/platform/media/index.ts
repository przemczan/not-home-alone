// What modules prepare images and videos with (docs/chat/decisions/0004, 0008, 0009), and what the
// composition root builds it from.
export {
  DISPLAY_SIZE,
  THUMBNAIL_SIZE,
  type MediaCopies,
  type MediaFile,
  type MediaSource,
  type ModuleMedia,
  type PreparedMedia,
} from "./module-media.ts";
export { MEDIA_QUEUE_TIMEOUT_MS, MediaProcessingBusy, mediaLimit } from "./media-limit.ts";
export { Ffmpeg, FFMPEG_RUN_TIMEOUT_MS, type FfmpegOptions } from "./ffmpeg.ts";
export { emptyMediaWork, MediaPreparer, type MediaPreparerDependencies } from "./media-preparer.ts";
export { IMAGE_MAX_PIXELS, SharpImages } from "./sharp-images.ts";
