import { PasswordRejected } from "../domain/errors.ts";
import { mayManage } from "../domain/member.ts";
import { passwordRejections } from "../domain/password-rules.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { MembersChangedPublisher } from "../ports/members-changed-publisher.ts";
import type { PasswordHasher } from "../ports/password-hasher.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, memberToManage, type Actor } from "./actor.ts";
import type { AssistantEnder } from "./assistant-ender.ts";

/**
 * A Parent (for a Child) or an admin sets a one-time password, under the password rules, to hand
 * over in person (docs/accounts-and-access/decisions/0006-members-without-email.md). Every session
 * of the member ends; once they sign in with it, they must set their own before anything else.
 */
export class SetOneTimePassword {
  readonly #members: MemberRepository;
  readonly #sessions: SessionRepository;
  readonly #notifier: SessionEndedNotifier;
  readonly #hasher: PasswordHasher;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #assistants: AssistantEnder;
  readonly #membersChanged: MembersChangedPublisher;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly sessions: SessionRepository;
    readonly notifier: SessionEndedNotifier;
    readonly hasher: PasswordHasher;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
    readonly assistants: AssistantEnder;
    readonly membersChanged: MembersChangedPublisher;
  }) {
    this.#members = dependencies.members;
    this.#sessions = dependencies.sessions;
    this.#notifier = dependencies.notifier;
    this.#hasher = dependencies.hasher;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#assistants = dependencies.assistants;
    this.#membersChanged = dependencies.membersChanged;
  }

  async execute(
    actor: Actor,
    memberId: string,
    password: string,
    origin: AuditOrigin,
  ): Promise<void> {
    const member = memberToManage(this.#members, actor, memberId, mayManage);
    assertRecentSignIn(actor, this.#clock.now());
    const rejections = passwordRejections(password);
    if (rejections.length > 0) throw new PasswordRejected(rejections);
    const passwordHash = await this.#hasher.hash(password);

    const ended = this.#transactions.run(() => {
      this.#members.setOneTimePasswordHash(member.familyId, member.id, passwordHash);
      const endedSessions = this.#sessions.removeAllForMember(member.familyId, member.id);
      this.#audit.record({
        type: "password.one-time-set",
        details: { sessionsEnded: endedSessions.length },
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
    // A member without a password may have been waiting for set-up, which this ends.
    if (member.passwordHash === null) this.#membersChanged.membersChanged(member.familyId);
  }
}
