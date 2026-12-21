import { LastAdmin } from "../domain/errors.ts";
import { mayMarkAdmin, type Member } from "../domain/member.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { MembersChangedPublisher } from "../ports/members-changed-publisher.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, memberToManage, type Actor } from "./actor.ts";
import type { SecondFactorKeeper } from "./second-factor-keeper.ts";

/**
 * An admin marks or unmarks a Parent as admin
 * (docs/accounts-and-access/decisions/0010-several-admins.md); the family always keeps at least one
 * enabled admin. Unmarking an admin whose only second factors are passkeys turns their second step
 * off, so their recovery codes go in the same transaction
 * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md).
 */
export class SetAdmin {
  readonly #members: MemberRepository;
  readonly #secondFactors: Pick<SecondFactorKeeper, "removeCodesUnlessSecondStep">;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #membersChanged: MembersChangedPublisher;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly secondFactors: Pick<SecondFactorKeeper, "removeCodesUnlessSecondStep">;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
    readonly membersChanged: MembersChangedPublisher;
  }) {
    this.#members = dependencies.members;
    this.#secondFactors = dependencies.secondFactors;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#membersChanged = dependencies.membersChanged;
  }

  /** Answers the member as they are now; marking them as they already are changes nothing. */
  execute(actor: Actor, memberId: string, isAdmin: boolean, origin: AuditOrigin): Member {
    const marked = this.#transactions.run(() => {
      const member = memberToManage(this.#members, actor, memberId, mayMarkAdmin);
      assertRecentSignIn(actor, this.#clock.now());
      if (member.isAdmin === isAdmin) return { member, changed: false };
      if (
        !isAdmin &&
        member.disabledAt === null &&
        this.#members.countAdmins(actor.familyId) <= 1
      ) {
        throw new LastAdmin();
      }
      this.#members.setAdmin(member.familyId, member.id, isAdmin);
      const entry = {
        actor: { kind: "member", memberId: actor.memberId },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      } as const;
      if (isAdmin) {
        this.#audit.record({ type: "member.admin-marked", details: {}, ...entry });
      } else {
        const recoveryCodesDeleted = this.#secondFactors.removeCodesUnlessSecondStep({
          familyId: member.familyId,
          memberId: member.id,
          isAdmin: false,
        });
        this.#audit.record({
          type: "member.admin-unmarked",
          details: recoveryCodesDeleted ? { recoveryCodesDeleted } : {},
          ...entry,
        });
      }
      return { member: { ...member, isAdmin }, changed: true };
    });
    if (marked.changed) this.#membersChanged.membersChanged(marked.member.familyId);
    return marked.member;
  }
}
