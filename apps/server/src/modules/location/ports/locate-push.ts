/** "Locate now"'s push, asking a member's phone for a fresh position. */
export interface LocateAsk {
  /** The member whose phone is asked. */
  readonly memberId: string;
  /** Who asked, by their display name, which the push's title shows. */
  readonly askerName: string;
}

/**
 * Pushes "locate now" to a member's phones (docs/location/decisions/0007-live-position-and-locate-now.md):
 * outside the notification types, to the member's mobile-app registrations only.
 */
export interface LocatePush {
  /** Queues the push to each of the member's phones; answers how many, 0 for none. */
  ask(request: LocateAsk): number;
}

/** How often a caller may ask about one member, kept in memory; the platform's RateLimiter is one. */
export interface LocateLimit {
  /** How long until the key may ask again; 0 when it may now. */
  retryAfterMs(key: string): number;
  record(key: string): void;
}

/** Where each "locate now" is logged, so a member's report can be traced; pino's logger is one. */
export interface LocateLog {
  info(details: object, message: string): void;
}
