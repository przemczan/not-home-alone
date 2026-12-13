import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";

/** Ends a member's session, as a `sign-out` audit entry. */
export class SignOut {
  readonly #sessions: SessionRepository;
  readonly #notifier: SessionEndedNotifier;
  readonly #audit: AuditRecorder;

  constructor(sessions: SessionRepository, notifier: SessionEndedNotifier, audit: AuditRecorder) {
    this.#sessions = sessions;
    this.#notifier = notifier;
    this.#audit = audit;
  }

  execute(
    session: { readonly familyId: string; readonly sessionId: string; readonly memberId: string },
    origin: AuditOrigin,
  ): void {
    this.#sessions.remove(session.familyId, session.sessionId);
    this.#notifier.sessionEnded(session.sessionId);
    this.#audit.record({
      type: "sign-out",
      details: {},
      actor: { kind: "member", memberId: session.memberId },
      targetMemberId: session.memberId,
      outcome: "succeeded",
      origin,
    });
  }
}
