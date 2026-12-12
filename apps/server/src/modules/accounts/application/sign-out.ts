import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";

export class SignOut {
  readonly #sessions: SessionRepository;
  readonly #notifier: SessionEndedNotifier;

  constructor(sessions: SessionRepository, notifier: SessionEndedNotifier) {
    this.#sessions = sessions;
    this.#notifier = notifier;
  }

  execute(familyId: string, sessionId: string): void {
    this.#sessions.remove(familyId, sessionId);
    this.#notifier.sessionEnded(sessionId);
  }
}
