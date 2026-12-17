import { EmailTaken, LinkedEmailUnusable, SsoLinkNotFound } from "../domain/errors.ts";
import type { Member } from "../domain/member.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { SsoLinkRepository } from "../ports/sso-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, ownMember, type Actor } from "./actor.ts";
import type { EmailConfirmations } from "./email-confirmations.ts";

/**
 * The member makes one of their linked sign-ins' emails their confirmed email, without a link,
 * when its provider marked it verified (docs/accounts-and-access/decisions/0027-confirmed-email.md).
 * Sign-in still matches only on the link's (issuer, subject).
 */
export class UseLinkedEmail {
  readonly #members: MemberRepository;
  readonly #links: SsoLinkRepository;
  readonly #confirmations: EmailConfirmations;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly links: SsoLinkRepository;
    readonly confirmations: EmailConfirmations;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#members = dependencies.members;
    this.#links = dependencies.links;
    this.#confirmations = dependencies.confirmations;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  /**
   * Answers the member as they are now. `SsoLinkNotFound` for a link that isn't theirs,
   * `LinkedEmailUnusable` for one without a verified email, `EmailTaken` when another member
   * confirmed it.
   */
  execute(actor: Actor, linkId: string, origin: AuditOrigin): Member {
    assertRecentSignIn(actor, this.#clock.now());
    return this.#transactions.run(() => {
      const member = ownMember(this.#members, actor);
      const link = this.#links.findForMember(member.familyId, member.id, linkId);
      if (link === undefined) throw new SsoLinkNotFound();
      if (link.email === null || !link.emailVerified) throw new LinkedEmailUnusable();
      const email = link.email;
      if (email !== member.email && this.#members.confirmedEmailInUse(email)) {
        throw new EmailTaken();
      }
      this.#members.confirmEmail(member.familyId, member.id, email);
      this.#confirmations.removeForMember(member);
      if (email !== member.email) {
        this.#audit.record({
          type: "member.email-changed",
          details: { change: member.email === null ? "added" : "changed", via: "linked-account" },
          actor: { kind: "member", memberId: member.id },
          targetMemberId: member.id,
          outcome: "succeeded",
          origin,
        });
      }
      return { ...member, email, pendingEmail: null };
    });
  }
}
