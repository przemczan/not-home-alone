import { EmailNotSet, NoPendingEmail } from "../domain/errors.ts";
import type { Member } from "../domain/member.ts";
import type { AuditOrigin } from "../ports/audit-recorder.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { ownMember, type Actor } from "./actor.ts";
import type { EmailConfirmations } from "./email-confirmations.ts";

/**
 * "Confirm" and "Send again" (docs/accounts-and-access/decisions/0027-confirmed-email.md): a new
 * link to the member's pending email, which voids every older one.
 */
export class SendEmailConfirmation {
  readonly #members: MemberRepository;
  readonly #confirmations: EmailConfirmations;
  readonly #transactions: TransactionRunner;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly confirmations: EmailConfirmations;
    readonly transactions: TransactionRunner;
  }) {
    this.#members = dependencies.members;
    this.#confirmations = dependencies.confirmations;
    this.#transactions = dependencies.transactions;
  }

  /**
   * Answers the member as they are now. `NoPendingEmail` without an email waiting, `EmailNotSet`
   * without a mail server, `EmailSendingFailed` when the mail server didn't take the link.
   */
  async execute(actor: Actor, origin: AuditOrigin): Promise<Member> {
    const member = ownMember(this.#members, actor);
    const pendingEmail = member.pendingEmail;
    if (pendingEmail === null) throw new NoPendingEmail();
    if (!this.#confirmations.isAvailable()) throw new EmailNotSet();
    this.#confirmations.assertMaySend(member.id);
    const issued = this.#transactions.run(() => this.#confirmations.issue(member, pendingEmail));
    await this.#confirmations.send(member, issued, actor.memberId, origin);
    return member;
  }
}
