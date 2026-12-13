import { InvitationNotFound, NotAllowed } from "../domain/errors.ts";
import { mayInvite } from "../domain/member.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { InvitationRepository } from "../ports/invitation-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, type Actor } from "./actor.ts";

/** An admin revokes an open invitation, so its link stops working. */
export class RevokeInvitation {
  readonly #invitations: InvitationRepository;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly invitations: InvitationRepository;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#invitations = dependencies.invitations;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  /** Throws `InvitationNotFound` for one that isn't open: unknown, used, expired or revoked. */
  execute(actor: Actor, invitationId: string, origin: AuditOrigin): void {
    if (!mayInvite(actor)) throw new NotAllowed();
    const now = this.#clock.now();
    assertRecentSignIn(actor, now);
    this.#transactions.run(() => {
      if (!this.#invitations.revoke(actor.familyId, invitationId, now)) {
        throw new InvitationNotFound();
      }
      this.#audit.record({
        type: "invitation.revoked",
        details: { invitationId },
        actor: { kind: "member", memberId: actor.memberId },
        targetMemberId: null,
        outcome: "succeeded",
        origin,
      });
    });
  }
}
