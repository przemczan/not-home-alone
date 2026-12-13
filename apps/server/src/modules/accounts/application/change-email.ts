import { MemberNotFound } from "../domain/errors.ts";
import type { Member } from "../domain/member.ts";
import { normalizeEmail } from "../domain/profile.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, type Actor } from "./actor.ts";

/**
 * The member adds, changes or removes their own email, after a recent sign-in
 * (docs/accounts-and-access/decisions/0013-profile-and-avatar.md); nobody else sets it. The audit
 * entry says which, never the address.
 */
export class ChangeEmail {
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

  /** Answers the member as they are now; `EmailTaken` when another member uses the email. */
  execute(actor: Actor, email: string | null, origin: AuditOrigin): Member {
    assertRecentSignIn(actor, this.#clock.now());
    return this.#transactions.run(() => {
      const member = this.#members.findById(actor.familyId, actor.memberId);
      if (member === undefined) throw new MemberNotFound();
      const after = email === null ? null : normalizeEmail(email);
      if (after === member.email) return member;

      this.#members.setEmail(member.familyId, member.id, after);
      this.#audit.record({
        type: "member.email-changed",
        details: { change: emailChange(member.email, after) },
        actor: { kind: "member", memberId: actor.memberId },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      return { ...member, email: after };
    });
  }
}

function emailChange(before: string | null, after: string | null): "added" | "changed" | "removed" {
  if (before === null) return "added";
  return after === null ? "removed" : "changed";
}
