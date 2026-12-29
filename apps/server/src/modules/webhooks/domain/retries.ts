const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

// The rules of docs/integrations/webhooks.md#retries-and-giving-up.

/** How long after each failed try the next one is; after the last there is none. */
const RETRY_DELAYS_MS: readonly number[] = [
  MINUTE_MS,
  5 * MINUTE_MS,
  30 * MINUTE_MS,
  2 * HOUR_MS,
  6 * HOUR_MS,
  12 * HOUR_MS,
  DAY_MS,
];

/** How far a delay is varied either way, so events that failed together don't all come back at once. */
const DELAY_VARIATION = 0.1;

/** The longest `Retry-After` followed. */
const LONGEST_ASKED_DELAY_MS = DAY_MS;

/** A late "someone arrived" does harm. */
const ABOUT_PLACE_LIFETIME_MS = 10 * MINUTE_MS;

const FAILING_BEFORE_SWITCHED_OFF_MS = 5 * DAY_MS;

export interface FailedTry {
  /** The tries so far, this one included. */
  readonly tries: number;
  readonly at: Date;
  /** Past it the event is no longer worth telling; null for no limit. */
  readonly giveUpAt: Date | null;
  /** What the receiver's `Retry-After` asked for; null for none. */
  readonly askedDelayMs: number | null;
  /** From 0 up to 1. */
  readonly random: number;
}

/** When to try again, or undefined to give the event up. */
export function nextTryAfter(failed: FailedTry): Date | undefined {
  const delay = RETRY_DELAYS_MS[failed.tries - 1];
  if (delay === undefined) return undefined;
  const varied = delay * (1 - DELAY_VARIATION + 2 * DELAY_VARIATION * failed.random);
  const asked = Math.min(failed.askedDelayMs ?? 0, LONGEST_ASKED_DELAY_MS);
  const next = new Date(failed.at.getTime() + Math.round(Math.max(varied, asked)));
  return failed.giveUpAt !== null && next > failed.giveUpAt ? undefined : next;
}

/** When an event about a member at a place is given up: soon, and never past when it may still be told. */
export function aboutPlaceGivenUpAt(happenedAt: Date, mayBeToldUntil: Date): Date {
  return new Date(
    Math.min(happenedAt.getTime() + ABOUT_PLACE_LIFETIME_MS, mayBeToldUntil.getTime()),
  );
}

export function hasFailedTooLong(failingSince: Date, now: Date): boolean {
  return now.getTime() - failingSince.getTime() >= FAILING_BEFORE_SWITCHED_OFF_MS;
}
