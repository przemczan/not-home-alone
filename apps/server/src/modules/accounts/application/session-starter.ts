import { randomUUID } from "node:crypto";
import type { Member } from "../domain/member.ts";
import {
  cookieMaxAgeSeconds,
  recentSignInUntil,
  type Session,
  type SessionLifetimes,
} from "../domain/session.ts";
import type { AuditOrigin } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";

/** A member just signed in: the session and the token only the member's browser holds. */
export interface SignedIn {
  readonly token: string;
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
}

/** Answers what a session belongs to once started, as {@link SignedIn} tells the browser. */
export function signedInWith(
  session: Session,
  member: Member,
  token: string,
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
      userAgent: start.origin.userAgent,
      ip: start.origin.ip,
    };
    this.#sessions.add(session);
    return signedInWith(session, member, token, this.#lifetimes(), now);
  }
}
