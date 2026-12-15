import { randomUUID } from "node:crypto";
import type { Member } from "../domain/member.ts";
import {
  cookieMaxAgeSeconds,
  recentSignInUntil,
  type Session,
  type SessionClient,
  type SessionLifetimes,
} from "../domain/session.ts";
import type { AuditOrigin } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";

/** A member just signed in: the session and the token only the member's browser or app holds. */
export interface SignedIn {
  /**
   * The session's new token; null when a renewed app session keeps the one it has, which the app
   * sends as a bearer header and couldn't learn again.
   */
  readonly token: string | null;
  readonly member: Member;
  readonly sessionId: string;
  readonly sharedDevice: boolean;
  readonly recentSignInUntil: Date;
  /** How long the session's cookie lasts: until the session's at-most limit. */
  readonly cookieMaxAgeSeconds: number;
}

/** How a session starts: on which kind of device, and from where. */
export interface SessionStart {
  readonly sharedDevice: boolean;
  readonly origin: AuditOrigin;
  /** A browser's session, by cookie, when left out; the native app's swap starts an `app` one. */
  readonly client?: SessionClient;
}

/** Answers what a session belongs to once started, as {@link SignedIn} tells the browser. */
export function signedInWith(
  session: Session,
  member: Member,
  token: string | null,
  lifetimes: SessionLifetimes,
  now: Date,
): SignedIn {
  return {
    token,
    member,
    sessionId: session.id,
    sharedDevice: session.sharedDevice,
    recentSignInUntil: recentSignInUntil(session),
    cookieMaxAgeSeconds: cookieMaxAgeSeconds(session, lifetimes, now),
  };
}

/**
 * The token a renewed session holds: a browser's gets a new one, so a cookie planted or seen before
 * the renewal can't use it; an app's keeps its own, as a header token can't be planted and the app
 * couldn't learn a new one. `token` is null when it is kept.
 */
export function renewalToken(
  session: Session,
  tokens: TokenGenerator,
): { readonly token: string | null; readonly tokenHash: Uint8Array } {
  if (session.client === "app") return { token: null, tokenHash: session.tokenHash };
  const token = tokens.newToken();
  return { token, tokenHash: tokens.hashOf(token) };
}

/** Starts a session for a member who proved who they are; it counts as a recent sign-in. */
export class SessionStarter {
  readonly #sessions: SessionRepository;
  readonly #tokens: TokenGenerator;
  readonly #clock: Clock;
  readonly #lifetimes: () => SessionLifetimes;

  constructor(dependencies: {
    readonly sessions: SessionRepository;
    readonly tokens: TokenGenerator;
    readonly clock: Clock;
    readonly lifetimes: () => SessionLifetimes;
  }) {
    this.#sessions = dependencies.sessions;
    this.#tokens = dependencies.tokens;
    this.#clock = dependencies.clock;
    this.#lifetimes = dependencies.lifetimes;
  }

  start(member: Member, start: SessionStart): SignedIn {
    const now = this.#clock.now();
    const token = this.#tokens.newToken();
    const session: Session = {
      id: randomUUID(),
      familyId: member.familyId,
      memberId: member.id,
      tokenHash: this.#tokens.hashOf(token),
      createdAt: now,
      lastUsedAt: now,
      recentSignInAt: now,
      sharedDevice: start.sharedDevice,
      client: start.client ?? "browser",
      userAgent: start.origin.userAgent,
      ip: start.origin.ip,
    };
    this.#sessions.add(session);
    return signedInWith(session, member, token, this.#lifetimes(), now);
  }
}
