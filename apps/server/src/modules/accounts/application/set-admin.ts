import { LastAdmin } from "../domain/errors.ts";
import { mayMarkAdmin, type Member } from "../domain/member.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, memberToManage, type Actor } from "./actor.ts";

/**
 * An admin marks or unmarks a Parent as admin
 * (docs/accounts-and-access/decisions/0010-several-admins.md); the family always keeps at least one
 * enabled admin.
 */
export class SetAdmin {
  readonly #members: MemberRepository;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  /** Answers the member as they are now; marking them as they already are changes nothing. */
  execute(actor: Actor, memberId: string, isAdmin: boolean, origin: AuditOrigin): Member {
    return this.#transactions.run(() => {
      const member = memberToManage(this.#members, actor, memberId, mayMarkAdmin);
      assertRecentSignIn(actor, this.#clock.now());
      if (member.isAdmin === isAdmin) return member;
      if (
        !isAdmin &&
        member.disabledAt === null &&
        this.#members.countAdmins(actor.familyId) <= 1
      ) {
        throw new LastAdmin();
      }
      this.#members.setAdmin(member.familyId, member.id, isAdmin);
      this.#audit.record({
        type: isAdmin ? "member.admin-marked" : "member.admin-unmarked",
        details: {},
        actor: { kind: "member", memberId: actor.memberId },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      return { ...member, isAdmin };
    });
  }
}
