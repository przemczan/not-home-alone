import type { SessionLifetimes } from "../domain/session.ts";
import type { Clock } from "../ports/clock.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";

/**
 * Sweeps the sessions that ended from the table. A session ends lazily, when it is next used, so
 * one never used again would stay without this. Timeouts aren't audited: no request is behind them.
 */
export class RemoveEndedSessions {
  readonly #sessions: SessionRepository;
  readonly #notifier: SessionEndedNotifier;
  readonly #clock: Clock;
  readonly #lifetimes: () => SessionLifetimes;

  constructor(dependencies: {
    readonly sessions: SessionRepository;
    readonly notifier: SessionEndedNotifier;
    readonly clock: Clock;
    readonly lifetimes: () => SessionLifetimes;
  }) {
    this.#sessions = dependencies.sessions;
    this.#notifier = dependencies.notifier;
    this.#clock = dependencies.clock;
    this.#lifetimes = dependencies.lifetimes;
  }

  /** Answers how many sessions it removed. */
  execute(familyId: string): number {
    const removed = this.#sessions.removeEnded(familyId, this.#lifetimes(), this.#clock.now());
    for (const sessionId of removed) this.#notifier.sessionEnded(sessionId);
    return removed.length;
  }
}
