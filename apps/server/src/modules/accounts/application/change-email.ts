import { EmailTaken } from "../domain/errors.ts";
import type { Member } from "../domain/member.ts";
import { normalizeEmail } from "../domain/profile.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, ownMember, type Actor } from "./actor.ts";
import type { EmailConfirmations } from "./email-confirmations.ts";

/**
 * The member adds, changes or removes their own email, after a recent sign-in
 * (docs/accounts-and-access/decisions/0013-profile-and-avatar.md); nobody else sets it. A new email
 * waits until its confirmation link is opened, and the confirmed one stays in use until then
 * (docs/accounts-and-access/decisions/0027-confirmed-email.md). The audit entries never hold the
 * address.
 */
export class ChangeEmail {
  readonly #members: MemberRepository;
  readonly #confirmations: EmailConfirmations;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly confirmations: EmailConfirmations;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#members = dependencies.members;
    this.#confirmations = dependencies.confirmations;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  /**
   * Answers the member as they are now. `EmailTaken` when another member confirmed the email;
   * `EmailSendingFailed` when the mail server didn't take its link, which leaves it pending.
   */
  async execute(actor: Actor, email: string | null, origin: AuditOrigin): Promise<Member> {
    assertRecentSignIn(actor, this.#clock.now());
    const member = ownMember(this.#members, actor);
    if (email === null) return this.#remove(member, origin);
    const typed = normalizeEmail(email);
    if (typed === member.email) return this.#keepConfirmed(member);
    return this.#awaitConfirmation(actor, member, typed, origin);
  }

  /** Removes the confirmed and the pending email alike, and any link sent. */
  #remove(member: Member, origin: AuditOrigin): Member {
    if (member.email === null && member.pendingEmail === null) return member;
    this.#transactions.run(() => {
      this.#members.clearEmail(member.familyId, member.id);
      this.#confirmations.removeForMember(member);
      if (member.email === null) return;
      this.#audit.record({
        type: "member.email-changed",
        details: { change: "removed" },
        actor: { kind: "member", memberId: member.id },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
    });
    return { ...member, email: null, pendingEmail: null };
  }

  /** The confirmed email typed again: the one waiting, if any, is dropped. */
  #keepConfirmed(member: Member): Member {
    if (member.pendingEmail === null) return member;
    this.#transactions.run(() => {
      this.#members.setPendingEmail(member.familyId, member.id, null);
      this.#confirmations.removeForMember(member);
    });
    return { ...member, pendingEmail: null };
  }

  /** Keeps the email pending and, with a mail server set, sends it a new link once it commits. */
  async #awaitConfirmation(
    actor: Actor,
    member: Member,
    typed: string,
    origin: AuditOrigin,
  ): Promise<Member> {
    if (this.#members.confirmedEmailInUse(typed)) throw new EmailTaken();
    const sending = this.#confirmations.isAvailable();
    if (sending) this.#confirmations.assertMaySend(member.id);
    const pending: Member = { ...member, pendingEmail: typed };
    const issued = this.#transactions.run(() => {
      this.#members.setPendingEmail(member.familyId, member.id, typed);
      if (sending) return this.#confirmations.issue(pending, typed);
      // A link sent to an earlier pending email no longer confirms anything.
      this.#confirmations.removeForMember(member);
      return null;
    });
    if (issued === null) {
      this.#confirmations.recordRequest(member, actor.memberId, "not-set", origin);
    } else {
      await this.#confirmations.send(pending, issued, actor.memberId, origin);
    }
    return pending;
  }
}
