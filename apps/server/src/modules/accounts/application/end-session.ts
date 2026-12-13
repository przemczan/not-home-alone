import { SessionNotFound } from "../domain/errors.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";

/**
 * Ends one of the caller's own sessions, as a `session.ended` audit entry; that device's next
 * request is signed out. Another member's session is {@link SessionNotFound}, as an unknown one is,
 * so no answer tells which sessions exist.
 */
export class EndSession {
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
    sessionId: string,
    origin: AuditOrigin,
  ): void {
    const session = this.#sessions.findById(caller.familyId, sessionId);
    if (session?.memberId !== caller.memberId) throw new SessionNotFound();
    this.#sessions.remove(caller.familyId, session.id);
    this.#notifier.sessionEnded(session.id);
    this.#audit.record({
      type: "session.ended",
      details: {
        reason: "ended-by-member",
        sessionId: session.id,
        sharedDevice: session.sharedDevice,
      },
      actor: { kind: "member", memberId: caller.memberId },
      targetMemberId: caller.memberId,
      outcome: "succeeded",
      origin,
    });
  }
}
