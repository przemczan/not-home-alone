/** Secret tokens for sessions and set-up links, kept in storage only as their hash. */
export interface TokenGenerator {
  /** A new token, unguessable, safe in a URL and a cookie. */
  newToken(): string;
  /** The hash a token is stored and found by. */
  hashOf(token: string): Uint8Array;
}
