import { randomUUID } from "node:crypto";
import type { Language } from "@nothomealone/translations";
import {
  invitationExpiresAt,
  invitationUrl,
  normalizeEmail,
  type Invitation,
  type InvitationLifetimeInDays,
} from "../domain/invitation.ts";
import { mayInvite, type Role } from "../domain/member.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { InvitationRepository } from "../ports/invitation-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertAllowed, assertRecentSignIn, type Actor } from "./actor.ts";
import type { CreatedInvitation, InvitationEmailing } from "./invitation-emailing.ts";

export interface NewInvitation {
  readonly role: Role;
  readonly lifetimeInDays: InvitationLifetimeInDays;
  /** The invitee's address, which the invitation is sent to when a mail server is set. */
  readonly email?: string | undefined;
  /** The language of its email; the instance's default language when left out. */
  readonly language?: Language | undefined;
}

/**
 * An admin makes a single-use invitation with the role the invitee joins with
 * (docs/accounts-and-access/decisions/0004-joining.md): a link to copy, also sent to its email when
 * a mail server is set. A failed send never fails the invitation.
 */
export class CreateInvitation {
  readonly #invitations: InvitationRepository;
  readonly #tokens: TokenGenerator;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #publicOrigin: string;
  readonly #audit: AuditRecorder;
  readonly #emailing: InvitationEmailing;

  constructor(dependencies: {
    readonly invitations: InvitationRepository;
    readonly tokens: TokenGenerator;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly publicOrigin: string;
    readonly audit: AuditRecorder;
    readonly emailing: InvitationEmailing;
  }) {
    this.#invitations = dependencies.invitations;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#publicOrigin = dependencies.publicOrigin;
    this.#audit = dependencies.audit;
    this.#emailing = dependencies.emailing;
  }

  async execute(
    actor: Actor,
    details: NewInvitation,
    origin: AuditOrigin,
  ): Promise<CreatedInvitation> {
    assertAllowed(actor, mayInvite);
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
      email: details.email === undefined ? null : normalizeEmail(details.email),
      language: details.language ?? null,
      emailedAt: null,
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
    const sent = await this.#emailing.send(actor, invitation, token, origin);
    return { ...sent, url: invitationUrl(this.#publicOrigin, token) };
  }
}
