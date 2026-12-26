import { mayManage } from "../domain/member.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, memberToManage, type Actor } from "./actor.ts";
import type { AssistantEnder } from "./assistant-ender.ts";

/**
 * A Parent (for a Child) or an admin ends every session of a member
 * (docs/accounts-and-access/decisions/0012-parent-manages-child.md); each of their devices is
 * signed out.
 */
export class EndMemberSessions {
  readonly #members: MemberRepository;
  readonly #sessions: SessionRepository;
  readonly #notifier: SessionEndedNotifier;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #assistants: AssistantEnder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly sessions: SessionRepository;
    readonly notifier: SessionEndedNotifier;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
    readonly assistants: AssistantEnder;
  }) {
    this.#members = dependencies.members;
    this.#sessions = dependencies.sessions;
    this.#notifier = dependencies.notifier;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#assistants = dependencies.assistants;
  }

  /** Answers how many sessions ended. */
  execute(actor: Actor, memberId: string, origin: AuditOrigin): number {
    const member = memberToManage(this.#members, actor, memberId, mayManage);
    assertRecentSignIn(actor, this.#clock.now());
    const ended = this.#transactions.run(() => {
      const endedSessions = this.#sessions.removeAllForMember(member.familyId, member.id);
      this.#audit.record({
        type: "member.sessions-ended",
        details: { count: endedSessions.length },
        actor: { kind: "member", memberId: actor.memberId },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      this.#assistants.endAllOf(
        { familyId: member.familyId, memberId: member.id },
        { actor: { kind: "member", memberId: actor.memberId }, origin },
      );
      return endedSessions;
    });
    for (const sessionId of ended) this.#notifier.sessionEnded(sessionId);
    return ended.length;
  }
}
