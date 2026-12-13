import { endsAt, hasEnded, type Session, type SessionLifetimes } from "../domain/session.ts";
import type { Clock } from "../ports/clock.ts";
import type { SessionRepository } from "../ports/session-repository.ts";

/** One of a member's sessions, as the Sessions page shows it. */
export interface MemberSession {
  readonly session: Session;
  /** Whether the request came with this session. */
  readonly current: boolean;
  readonly endsAt: Date;
}

/** Lists the devices a member is signed in on: their sessions that haven't ended, last used first. */
export class ListSessions {
  readonly #sessions: SessionRepository;
  readonly #clock: Clock;
  readonly #lifetimes: () => SessionLifetimes;

  constructor(dependencies: {
    readonly sessions: SessionRepository;
    readonly clock: Clock;
    readonly lifetimes: () => SessionLifetimes;
  }) {
    this.#sessions = dependencies.sessions;
    this.#clock = dependencies.clock;
    this.#lifetimes = dependencies.lifetimes;
  }

  execute(caller: {
    readonly familyId: string;
    readonly memberId: string;
    readonly sessionId: string;
  }): readonly MemberSession[] {
    const now = this.#clock.now();
    const lifetimes = this.#lifetimes();
    return this.#sessions
      .listForMember(caller.familyId, caller.memberId)
      .filter((session) => !hasEnded(session, lifetimes, now))
      .map((session) => ({
        session,
        current: session.id === caller.sessionId,
        endsAt: endsAt(session, lifetimes),
      }));
  }
}
