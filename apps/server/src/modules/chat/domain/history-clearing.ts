/**
 * What clearing chat history takes, from every conversation of the family
 * (docs/chat/spec.md#clearing-chat-history): `old-files` the files of old messages, deleting those
 * left with nothing to show; `old-messages` the old messages, each as its author deletes it;
 * `everything` every conversation, General included, which is made again, empty, on first use.
 */
export type HistoryClearing = "old-files" | "old-messages" | "everything";

/** How old a message must be, in days, before a clearing takes it or its files; the tests hold it to the contracts'. */
export const CLEARING_AGE_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** How much a clearing takes, or took. */
export interface ClearingSize {
  /** The conversations it deletes; 0 unless `everything`. */
  readonly conversationCount: number;
  /** The messages it deletes, not counting those deleted already. */
  readonly messageCount: number;
  /** The files it deletes; a file's copies are no files of their own. */
  readonly fileCount: number;
  /** The bytes those files take, their copies included. */
  readonly bytes: number;
}

/** When a message posted before is old: {@link CLEARING_AGE_DAYS} before now. */
export function oldBefore(now: Date): Date {
  return new Date(now.getTime() - CLEARING_AGE_DAYS * DAY_MS);
}
