import { LastAdmin } from "../domain/errors.ts";
import { mayManage, type Member } from "../domain/member.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { MembersChangedPublisher } from "../ports/members-changed-publisher.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, memberToManage, type Actor } from "./actor.ts";
import type { AssistantEnder } from "./assistant-ender.ts";

/**
 * A Parent (for a Child) or an admin disables or enables a member
 * (docs/accounts-and-access/decisions/0012-parent-manages-child.md). Disabling ends every session of
 * theirs at once, and refuses the family's last enabled admin.
 */
export class SetMemberDisabled {
  readonly #members: MemberRepository;
  readonly #sessions: SessionRepository;
  readonly #notifier: SessionEndedNotifier;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #assistants: AssistantEnder;
  readonly #membersChanged: MembersChangedPublisher;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly sessions: SessionRepository;
    readonly notifier: SessionEndedNotifier;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
    readonly assistants: AssistantEnder;
    readonly membersChanged: MembersChangedPublisher;
  }) {
    this.#members = dependencies.members;
    this.#sessions = dependencies.sessions;
    this.#notifier = dependencies.notifier;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#assistants = dependencies.assistants;
    this.#membersChanged = dependencies.membersChanged;
  }

  /** Answers the member as they are now; asking for the state they are in changes nothing. */
  execute(actor: Actor, memberId: string, disabled: boolean, origin: AuditOrigin): Member {
    const now = this.#clock.now();
    const { member, ended, changed } = this.#transactions.run(() => {
      const target = memberToManage(this.#members, actor, memberId, mayManage);
      assertRecentSignIn(actor, now);
      if ((target.disabledAt !== null) === disabled) {
        return { member: target, ended: [], changed: false };
      }
      const done = disabled
        ? this.#disable(actor, target, now, origin)
        : this.#enable(actor, target, origin);
      return { ...done, changed: true };
    });
    for (const sessionId of ended) this.#notifier.sessionEnded(sessionId);
    if (changed) this.#membersChanged.membersChanged(member.familyId);
    return member;
  }

  #disable(
    actor: Actor,
    member: Member,
    now: Date,
    origin: AuditOrigin,
  ): { member: Member; ended: readonly string[] } {
    if (member.isAdmin && this.#members.countAdmins(member.familyId) <= 1) throw new LastAdmin();
    this.#members.setDisabled(member.familyId, member.id, now);
    const ended = this.#sessions.removeAllForMember(member.familyId, member.id);
    this.#audit.record({
      type: "member.disabled",
      details: { sessionsEnded: ended.length },
      actor: { kind: "member", memberId: actor.memberId },
      targetMemberId: member.id,
      outcome: "succeeded",
      origin,
    });
    this.#assistants.endAllOf(
      { familyId: member.familyId, memberId: member.id },
      { actor: { kind: "member", memberId: actor.memberId }, origin },
    );
    return { member: { ...member, disabledAt: now }, ended };
  }

  #enable(
    actor: Actor,
    member: Member,
    origin: AuditOrigin,
  ): { member: Member; ended: readonly string[] } {
    this.#members.setDisabled(member.familyId, member.id, null);
    this.#audit.record({
      type: "member.enabled",
      details: {},
      actor: { kind: "member", memberId: actor.memberId },
      targetMemberId: member.id,
      outcome: "succeeded",
      origin,
    });
    return { member: { ...member, disabledAt: null }, ended: [] };
  }
}
