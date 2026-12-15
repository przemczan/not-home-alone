import type { Member } from "../domain/member.ts";
import type { AdminEnrolmentDue } from "../domain/sign-in-methods.ts";
import {
  hasEnded,
  needsLastUsedUpdate,
  type Session,
  type SessionClient,
  type SessionLifetimes,
} from "../domain/session.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type {
  RecoveryCodeRepository,
  SecondFactorRepository,
} from "../ports/second-factor-repository.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import { adminEnrolmentDueOf } from "./session-status.ts";

export interface ResolvedSession {
  readonly member: Member;
  readonly session: Session;
  /**
   * Why the member, marked admin, acts as a Parent for now: no second factor or no recovery codes
   * yet; null when they act as an admin or aren't one.
   */
  readonly adminEnrolmentDue: AdminEnrolmentDue | null;
}

/** Finds the member a session token signs in, and marks the session used. */
export class ResolveSession {
  readonly #sessions: SessionRepository;
  readonly #members: MemberRepository;
  readonly #factors: SecondFactorRepository;
  readonly #codes: RecoveryCodeRepository;
  readonly #tokens: TokenGenerator;
  readonly #notifier: SessionEndedNotifier;
  readonly #clock: Clock;
  readonly #lifetimes: () => SessionLifetimes;

  constructor(dependencies: {
    readonly sessions: SessionRepository;
    readonly members: MemberRepository;
    readonly factors: SecondFactorRepository;
    readonly codes: RecoveryCodeRepository;
    readonly tokens: TokenGenerator;
    readonly notifier: SessionEndedNotifier;
    readonly clock: Clock;
    /** Read on every check, so an admin's change applies to sessions already signed in. */
    readonly lifetimes: () => SessionLifetimes;
  }) {
    this.#sessions = dependencies.sessions;
    this.#members = dependencies.members;
    this.#factors = dependencies.factors;
    this.#codes = dependencies.codes;
    this.#tokens = dependencies.tokens;
    this.#notifier = dependencies.notifier;
    this.#clock = dependencies.clock;
    this.#lifetimes = dependencies.lifetimes;
  }

  /**
   * The session and its member, or null when the token is unknown, its session has ended, or its
   * member is disabled. A browser's token resolves only by its cookie and an app's only by its
   * bearer header, so neither is accepted where it was never meant to travel.
   */
  execute(familyId: string, token: string, client: SessionClient): ResolvedSession | null {
    const session = this.#sessions.findByTokenHash(familyId, this.#tokens.hashOf(token));
    if (session?.client !== client) return null;
    const now = this.#clock.now();
    if (hasEnded(session, this.#lifetimes(), now)) {
      this.#sessions.remove(familyId, session.id);
      this.#notifier.sessionEnded(session.id);
      return null;
    }
    const member = this.#members.findById(familyId, session.memberId);
    // Disabling ends every session already; this covers a request that raced it.
    if (member === undefined || member.disabledAt !== null) return null;
    const adminEnrolmentDue = adminEnrolmentDueOf(member, this.#factors, this.#codes);
    if (!needsLastUsedUpdate(session, now)) return { member, session, adminEnrolmentDue };
    this.#sessions.updateLastUsed(familyId, session.id, now);
    return { member, session: { ...session, lastUsedAt: now }, adminEnrolmentDue };
  }
}
