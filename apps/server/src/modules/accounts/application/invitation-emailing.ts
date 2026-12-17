import { invitationPath, type Invitation } from "../domain/invitation.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { InvitationRepository } from "../ports/invitation-repository.ts";
import type { EmailDelivery } from "../ports/email-delivery.ts";
import type { InvitationMailer } from "../ports/invitation-mailer.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** How sending an invitation's email went; `none` for an invitation without an email. */
export type InvitationEmailOutcome = EmailDelivery | { readonly status: "none" };

export interface CreatedInvitation {
  readonly invitation: Invitation;
  /** The link, shown only now: the token behind it is never stored. */
  readonly url: string;
  readonly email: InvitationEmailOutcome;
}

/**
 * Sends an invitation's link to its email (docs/accounts-and-access/decisions/0004-joining.md),
 * for a new invitation and for "Send again" alike: on success it records when, and every attempt
 * that reached the mail server is audited, without the address or the link.
 */
export class InvitationEmailing {
  readonly #invitations: InvitationRepository;
  readonly #members: MemberRepository;
  readonly #mailer: InvitationMailer;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly invitations: InvitationRepository;
    readonly members: MemberRepository;
    readonly mailer: InvitationMailer;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#invitations = dependencies.invitations;
    this.#members = dependencies.members;
    this.#mailer = dependencies.mailer;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  isSet(): boolean {
    return this.#mailer.isSet();
  }

  /** Sends the invitation with its token's link if it has an email; never throws for a failed send. */
  async send(
    actor: Actor,
    invitation: Invitation,
    token: string,
    origin: AuditOrigin,
  ): Promise<{ readonly invitation: Invitation; readonly email: InvitationEmailOutcome }> {
    if (invitation.email === null) return { invitation, email: { status: "none" } };
    const delivery = await this.#mailer.send({
      to: invitation.email,
      language: invitation.language,
      role: invitation.role,
      joinPath: invitationPath(token),
      expiresAt: invitation.expiresAt,
      inviterName: this.#members.findById(actor.familyId, actor.memberId)?.displayName ?? "",
    });
    if (delivery.status === "not-set") return { invitation, email: delivery };
    const emailed = this.#transactions.run(() => {
      const marked =
        delivery.status === "sent"
          ? this.#invitations.markEmailed(actor.familyId, invitation.id, this.#clock.now())
          : undefined;
      this.#audit.record({
        type: "invitation.emailed",
        details:
          delivery.status === "failed"
            ? { invitationId: invitation.id, reason: delivery.reason }
            : { invitationId: invitation.id },
        actor: { kind: "member", memberId: actor.memberId },
        targetMemberId: null,
        outcome: delivery.status === "sent" ? "succeeded" : "failed",
        origin,
      });
      return marked ?? invitation;
    });
    return { invitation: emailed, email: delivery };
  }
}
