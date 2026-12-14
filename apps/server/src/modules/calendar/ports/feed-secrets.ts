/** A feed link's token as made: given out once, its secret's hash the only part kept. */
export interface MadeFeedToken {
  /** The link's public id, the part of the token logs may hold. */
  readonly id: string;
  /** `<id>_<secret>`, as the link's path carries it. */
  readonly token: string;
  /** The SHA-256 of the secret, which the link's row keeps. */
  readonly secretHash: Uint8Array;
}

/** A token read from a feed's path, its shape checked, not yet its secret. */
export interface ParsedFeedToken {
  readonly id: string;
  readonly secret: string;
}

/** Makes feed links' secrets and checks them (docs/calendar/decisions/0013-ical-feed-as-built.md). */
export interface FeedSecrets {
  /** A new token, of a fresh id and a fresh secret. */
  make(): MadeFeedToken;
  /** The token's id and secret, `.ics` after it or not; undefined for a token of another shape. */
  parse(token: string): ParsedFeedToken | undefined;
  /** Whether the secret is the one whose hash is kept, compared in constant time. */
  matches(secret: string, secretHash: Uint8Array): boolean;
}
