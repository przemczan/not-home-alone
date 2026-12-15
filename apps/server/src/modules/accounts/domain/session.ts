const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** A sign-in, or a confirmed password, counts as recent this long. */
export const RECENT_SIGN_IN_MS = 10 * MINUTE_MS;
/** `last_used_at` moves at most this often, to spare the SD card a write per request. */
export const LAST_USED_RESOLUTION_MS = MINUTE_MS;

/** How long a session lasts: unused at most `idleMs`, and `maxMs` after sign-in at most. */
export interface SessionLifetime {
  readonly idleMs: number;
  readonly maxMs: number;
}

/** The lifetimes of sessions on a member's own device and on a shared one; an admin's setting. */
export interface SessionLifetimes {
  readonly own: SessionLifetime;
  readonly shared: SessionLifetime;
}

/** docs/accounts-and-access/decisions/0008-session-lifetimes.md, for a family that never changed them. */
export const DEFAULT_SESSION_LIFETIMES: SessionLifetimes = {
  own: { idleMs: 30 * DAY_MS, maxMs: 180 * DAY_MS },
  shared: { idleMs: HOUR_MS, maxMs: 12 * HOUR_MS },
};

/**
 * What a session signs in: a browser, whose token is its cookie, or the native app, whose token is
 * a bearer header (docs/architecture/decisions/0007-mobile-app-authentication.md). Each token is
 * taken only the way its session was started.
 */
export type SessionClient = "browser" | "app";

/** A signed-in browser's or app's session. The token itself is never stored, only its SHA-256. */
export interface Session {
  readonly id: string;
  readonly familyId: string;
  readonly memberId: string;
  readonly tokenHash: Uint8Array;
  readonly createdAt: Date;
  readonly lastUsedAt: Date;
  readonly recentSignInAt: Date;
  /**
   * Signed in on a shared device, so it lasts {@link SessionLifetimes.shared}; never an app's,
   * which is on the member's own device (0008).
   */
  readonly sharedDevice: boolean;
  readonly client: SessionClient;
  /** The browser's or app's user agent at sign-in. */
  readonly userAgent: string | null;
  /** The client's address at sign-in. */
  readonly ip: string | null;
}

/** The lifetime of a session of this kind. */
export function lifetimeOf(
  session: Pick<Session, "sharedDevice">,
  lifetimes: SessionLifetimes,
): SessionLifetime {
  return session.sharedDevice ? lifetimes.shared : lifetimes.own;
}

/** When the session ends if it isn't used again: the earlier of its two limits. */
export function endsAt(session: Session, lifetimes: SessionLifetimes): Date {
  const { idleMs, maxMs } = lifetimeOf(session, lifetimes);
  return new Date(
    Math.min(session.lastUsedAt.getTime() + idleMs, session.createdAt.getTime() + maxMs),
  );
}

/**
 * How long the session's cookie may last from `now`: until the session's at-most limit, so a
 * confirmed password, which sets the cookie again, never extends it.
 */
export function cookieMaxAgeSeconds(
  session: Session,
  lifetimes: SessionLifetimes,
  now: Date,
): number {
  const maxEnd = session.createdAt.getTime() + lifetimeOf(session, lifetimes).maxMs;
  return Math.max(0, Math.ceil((maxEnd - now.getTime()) / 1000));
}

/** Whether the session ended: unused for too long, or too long after sign-in, for its kind. */
export function hasEnded(session: Session, lifetimes: SessionLifetimes, now: Date): boolean {
  return now.getTime() >= endsAt(session, lifetimes).getTime();
}

export function recentSignInUntil(session: Session): Date {
  return new Date(session.recentSignInAt.getTime() + RECENT_SIGN_IN_MS);
}

export function needsLastUsedUpdate(session: Session, now: Date): boolean {
  return now.getTime() - session.lastUsedAt.getTime() >= LAST_USED_RESOLUTION_MS;
}

/** The lifetimes as Settings › Sign-in stores them, in minutes. */
export interface SessionLifetimesInMinutes {
  readonly ownIdleMinutes: number;
  readonly ownMaxMinutes: number;
  readonly sharedIdleMinutes: number;
  readonly sharedMaxMinutes: number;
}

export function sessionLifetimesFromMinutes(minutes: SessionLifetimesInMinutes): SessionLifetimes {
  return {
    own: { idleMs: minutes.ownIdleMinutes * MINUTE_MS, maxMs: minutes.ownMaxMinutes * MINUTE_MS },
    shared: {
      idleMs: minutes.sharedIdleMinutes * MINUTE_MS,
      maxMs: minutes.sharedMaxMinutes * MINUTE_MS,
    },
  };
}
