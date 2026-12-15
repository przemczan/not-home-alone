import type { SessionLifetimes } from "../domain/session.ts";
import type { AppSignInCodeRepository } from "../ports/app-sign-in-code-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";

/**
 * Sweeps the sessions that ended from the table. A session ends lazily, when it is next used, so
 * one never used again would stay without this. Timeouts aren't audited: no request is behind them.
 * The native app's sign-in codes that expired go with them.
 */
export class RemoveEndedSessions {
  readonly #sessions: SessionRepository;
  readonly #appSignInCodes: AppSignInCodeRepository;
  readonly #notifier: SessionEndedNotifier;
  readonly #clock: Clock;
  readonly #lifetimes: () => SessionLifetimes;

  constructor(dependencies: {
    readonly sessions: SessionRepository;
    readonly appSignInCodes: AppSignInCodeRepository;
    readonly notifier: SessionEndedNotifier;
    readonly clock: Clock;
    readonly lifetimes: () => SessionLifetimes;
  }) {
    this.#sessions = dependencies.sessions;
    this.#appSignInCodes = dependencies.appSignInCodes;
    this.#notifier = dependencies.notifier;
    this.#clock = dependencies.clock;
    this.#lifetimes = dependencies.lifetimes;
  }

  /** Answers how many sessions it removed. */
  execute(familyId: string): number {
    const now = this.#clock.now();
    this.#appSignInCodes.removeExpired(familyId, now);
    const removed = this.#sessions.removeEnded(familyId, this.#lifetimes(), now);
    for (const sessionId of removed) this.#notifier.sessionEnded(sessionId);
    return removed.length;
  }
}
