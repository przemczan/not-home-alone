import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";

/**
 * Ends every session of the caller, the current one included, as one `session.ended` audit entry;
 * every one of their devices is signed out.
 */
export class EndAllSessions {
  readonly #sessions: SessionRepository;
  readonly #notifier: SessionEndedNotifier;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly sessions: SessionRepository;
    readonly notifier: SessionEndedNotifier;
    readonly audit: AuditRecorder;
  }) {
    this.#sessions = dependencies.sessions;
    this.#notifier = dependencies.notifier;
    this.#audit = dependencies.audit;
  }

  execute(
    caller: { readonly familyId: string; readonly memberId: string },
    origin: AuditOrigin,
  ): void {
    const ended = this.#sessions.removeAllForMember(caller.familyId, caller.memberId);
    for (const sessionId of ended) this.#notifier.sessionEnded(sessionId);
    this.#audit.record({
      type: "session.ended",
      details: { reason: "ended-all", count: ended.length },
      actor: { kind: "member", memberId: caller.memberId },
      targetMemberId: caller.memberId,
      outcome: "succeeded",
      origin,
    });
  }
}
