import { randomUUID } from "node:crypto";
import { NotAllowed } from "../domain/errors.ts";
import {
  invitationExpiresAt,
  invitationUrl,
  type Invitation,
  type InvitationLifetimeInDays,
} from "../domain/invitation.ts";
import { mayInvite, type Role } from "../domain/member.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { InvitationRepository } from "../ports/invitation-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, type Actor } from "./actor.ts";

export interface CreatedInvitation {
  readonly invitation: Invitation;
  /** The link, shown only now: the token behind it is never stored. */
  readonly url: string;
}

/**
 * An admin makes a single-use invitation with the role the invitee joins with
 * (docs/accounts-and-access/decisions/0004-joining.md). For now it is a link to copy; sending it by
 * email waits for a mail server.
 */
export class CreateInvitation {
  readonly #invitations: InvitationRepository;
  readonly #tokens: TokenGenerator;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #publicOrigin: string;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly invitations: InvitationRepository;
    readonly tokens: TokenGenerator;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly publicOrigin: string;
    readonly audit: AuditRecorder;
  }) {
    this.#invitations = dependencies.invitations;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#publicOrigin = dependencies.publicOrigin;
    this.#audit = dependencies.audit;
  }

  execute(
    actor: Actor,
    details: { readonly role: Role; readonly lifetimeInDays: InvitationLifetimeInDays },
    origin: AuditOrigin,
  ): CreatedInvitation {
    if (!mayInvite(actor)) throw new NotAllowed();
    const now = this.#clock.now();
    assertRecentSignIn(actor, now);
    const token = this.#tokens.newToken();
    const invitation: Invitation = {
      id: randomUUID(),
      familyId: actor.familyId,
      tokenHash: this.#tokens.hashOf(token),
      role: details.role,
      createdBy: actor.memberId,
      createdAt: now,
      expiresAt: invitationExpiresAt(now, details.lifetimeInDays),
      usedAt: null,
      usedByMemberId: null,
      revokedAt: null,
    };
    this.#transactions.run(() => {
      this.#invitations.add(invitation);
      this.#audit.record({
        type: "invitation.created",
        details: {
          invitationId: invitation.id,
          role: invitation.role,
          expiresAt: invitation.expiresAt.toISOString(),
        },
        actor: { kind: "member", memberId: actor.memberId },
        targetMemberId: null,
        outcome: "succeeded",
        origin,
      });
    });
    return { invitation, url: invitationUrl(this.#publicOrigin, token) };
  }
}
