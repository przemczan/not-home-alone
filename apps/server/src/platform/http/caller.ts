/**
 * The signed-in member a request comes from. The platform knows callers only through this shape and
 * {@link CallerResolver}; the accounts module makes them.
 */
export interface Caller {
  readonly memberId: string;
  readonly familyId: string;
  readonly role: "parent" | "child";
  /**
   * Only a Parent may be an admin, and only with a second factor and recovery codes: a member
   * marked admin without them is false here, with {@link Caller.secondFactorEnrolmentRequired}
   * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md).
   */
  readonly isAdmin: boolean;
  /**
   * The member is marked admin but has no second factor or no recovery codes yet, so acts as a
   * Parent until they add one and save their codes.
   */
  readonly secondFactorEnrolmentRequired: boolean;
  readonly sessionId: string;
  /** Whether the session is on a shared device, with the shorter lifetimes. */
  readonly sharedDevice: boolean;
  /**
   * Until when the member counts as recently signed in, which `recentSignIn` routes need
   * (docs/accounts-and-access/decisions/0008-session-lifetimes.md).
   */
  readonly recentSignInUntil: Date;
  /**
   * The member signed in with a one-time password and must replace it before any signed-in route
   * but those marked `whilePasswordChangeRequired`.
   */
  readonly passwordChangeRequired: boolean;
}

/** Finds the caller of a session token; `main` binds it to the accounts module. */
export interface CallerResolver {
  /** The token's caller, or null when the token is unknown or its session has ended. */
  resolve(familyId: string, sessionToken: string): Caller | null;
}

export type SessionEndedListener = (sessionId: string) => void;

/**
 * Tells whoever holds something open for a session, such as a live-updates socket, that the session
 * ended, so they close it.
 */
export class SessionEndedHook {
  readonly #listeners = new Set<SessionEndedListener>();

  /** Calls `listener` for every session that ends from now on; the result stops it. */
  onSessionEnded(listener: SessionEndedListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  sessionEnded(sessionId: string): void {
    for (const listener of this.#listeners) listener(sessionId);
  }
}
