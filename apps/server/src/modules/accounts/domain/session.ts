const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** docs/accounts-and-access/decisions/0008-session-lifetimes.md, for a member's own device. */
export const SESSION_IDLE_LIMIT_MS = 30 * DAY_MS;
export const SESSION_MAX_LIFETIME_MS = 180 * DAY_MS;
/** A sign-in, or a confirmed password, counts as recent this long. */
export const RECENT_SIGN_IN_MS = 10 * MINUTE_MS;
/** `last_used_at` moves at most this often, to spare the SD card a write per request. */
export const LAST_USED_RESOLUTION_MS = MINUTE_MS;

// Shared devices (1 hour unused, 12 hours at most) and lifetimes an admin sets are part 4's.

/** A signed-in browser's session. The token itself is never stored, only its SHA-256. */
export interface Session {
  readonly id: string;
  readonly familyId: string;
  readonly memberId: string;
  readonly tokenHash: Uint8Array;
  readonly createdAt: Date;
  readonly lastUsedAt: Date;
  readonly recentSignInAt: Date;
}

/** Whether the session ended: unused for 30 days, or 180 days after sign-in. */
export function hasEnded(session: Session, now: Date): boolean {
  const time = now.getTime();
  return (
    time >= session.lastUsedAt.getTime() + SESSION_IDLE_LIMIT_MS ||
    time >= session.createdAt.getTime() + SESSION_MAX_LIFETIME_MS
  );
}

export function recentSignInUntil(session: Session): Date {
  return new Date(session.recentSignInAt.getTime() + RECENT_SIGN_IN_MS);
}

export function needsLastUsedUpdate(session: Session, now: Date): boolean {
  return now.getTime() - session.lastUsedAt.getTime() >= LAST_USED_RESOLUTION_MS;
}
