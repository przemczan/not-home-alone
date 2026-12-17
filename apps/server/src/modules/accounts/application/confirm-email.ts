import { assertConfirms } from "../domain/email-confirmation.ts";
import { EmailConfirmationInvalid } from "../domain/errors.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { EmailConfirmationRepository } from "../ports/email-confirmation-repository.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";

/**
 * Opens an email confirmation link, signed in or not
 * (docs/accounts-and-access/decisions/0027-confirmed-email.md): the member's pending email becomes
 * their confirmed one, and the link is marked used.
 */
export class ConfirmEmail {
  readonly #confirmations: EmailConfirmationRepository;
  readonly #members: MemberRepository;
  readonly #tokens: TokenGenerator;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly confirmations: EmailConfirmationRepository;
    readonly members: MemberRepository;
    readonly tokens: TokenGenerator;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#confirmations = dependencies.confirmations;
    this.#members = dependencies.members;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  /**
   * Throws `EmailConfirmationInvalid` for a link that can't confirm, and `EmailTaken` when another
   * member confirmed the email first.
   */
  execute(familyId: string, token: string, origin: AuditOrigin): void {
    const confirmation = this.#confirmations.findByTokenHash(familyId, this.#tokens.hashOf(token));
    if (confirmation === undefined) throw new EmailConfirmationInvalid("unknown");
    const { memberId } = confirmation;
    this.#transactions.run(() => {
      const member = this.#members.findById(familyId, memberId);
      const now = this.#clock.now();
      assertConfirms(confirmation, member, now);
      if (member === undefined) return;
      // Another request may have used the link since it was read.
      if (!this.#confirmations.markUsed(familyId, confirmation.id, now)) {
        throw new EmailConfirmationInvalid("used");
      }
      this.#members.confirmEmail(familyId, memberId, confirmation.email);
      // The used link stays, marked, so opening it again answers `used` until the hourly sweep;
      // a member has no other, as each new link deletes the older ones, and with nothing pending
      // no link of theirs confirms anything.
      this.#audit.record({
        type: "member.email-changed",
        details: { change: member.email === null ? "added" : "changed", via: "confirmation-link" },
        actor: { kind: "member", memberId },
        targetMemberId: memberId,
        outcome: "succeeded",
        origin,
      });
    });
  }
}
