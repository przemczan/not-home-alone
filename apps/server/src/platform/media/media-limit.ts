import { ConcurrencyLimit } from "../concurrency-limit.ts";

/** How long a file waits for the one before it; a photo takes a second or two, a video's poster more. */
export const MEDIA_QUEUE_TIMEOUT_MS = 30_000;

/**
 * Thrown when an image or a video had to wait too long for the server's one media slot; the caller
 * answers 503 with `Retry-After` and the member tries again later.
 */
export class MediaProcessingBusy extends Error {
  override readonly name = "MediaProcessingBusy";
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super("The server is busy with other images and videos.");
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * The server's one media slot (docs/chat/decisions/0004, 0008): avatars, images and videos take
 * turns, a whole file's processing at a time, so no two jobs' memory ever adds up on the 2 GB server.
 */
export function mediaLimit(queueTimeoutMs = MEDIA_QUEUE_TIMEOUT_MS): ConcurrencyLimit {
  return new ConcurrencyLimit(
    1,
    queueTimeoutMs,
    (retryAfterSeconds) => new MediaProcessingBusy(retryAfterSeconds),
  );
}
