import { randomUUID } from "node:crypto";
import { InvitationInvalid, PasswordRejected } from "../domain/errors.ts";
import type { Invitation } from "../domain/invitation.ts";
import { newMember, type Member } from "../domain/member.ts";
import { passwordRejections } from "../domain/password-rules.ts";
import { nextColour } from "../domain/profile.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { InvitationRepository } from "../ports/invitation-repository.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { PasswordHasher } from "../ports/password-hasher.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { InspectInvitation } from "./inspect-invitation.ts";
import type { SessionStarter, SignedIn } from "./session-starter.ts";

export interface InvitationAcceptance {
  readonly token: string;
  readonly username: string;
  readonly displayName: string;
  readonly password: string;
}

/** How the invitee will sign in: a password's hash, or an SSO provider linked right after. */
export type JoiningMethod =
  | { readonly method: "password"; readonly passwordHash: string }
  | { readonly method: "sso"; readonly providerId: string };

/**
 * Makes the invitee a member with the invitation's role, never an admin, and uses the invitation
 * up, inside the caller's transaction: joining with a password and with an SSO provider
 * (docs/accounts-and-access/decisions/0004-joining.md) share it.
 */
export class InvitationJoining {
  readonly #invitations: InvitationRepository;
  readonly #members: MemberRepository;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly invitations: InvitationRepository;
    readonly members: MemberRepository;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#invitations = dependencies.invitations;
    this.#members = dependencies.members;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  /**
   * Throws `UsernameTaken` for a username in use, and `InvitationInvalid` when another request
   * used the invitation first.
   */
  join(
    invitation: Invitation,
    details: { readonly username: string; readonly displayName: string },
    method: JoiningMethod,
    origin: AuditOrigin,
  ): Member {
    const now = this.#clock.now();
    const { familyId } = invitation;
    const member = newMember({
      id: randomUUID(),
      familyId,
      username: details.username,
      displayName: details.displayName,
      role: invitation.role,
      isAdmin: false,
      passwordHash: method.method === "password" ? method.passwordHash : null,
      createdAt: now,
      colour: nextColour(this.#members.colours(familyId)),
    });
    this.#members.add(member);
    if (!this.#invitations.markUsed(familyId, invitation.id, member.id, now)) {
      throw new InvitationInvalid();
    }
    this.#audit.record({
      type: "invitation.accepted",
      details: {
        invitationId: invitation.id,
        role: member.role,
        ...(method.method === "sso"
          ? { method: "sso" as const, providerId: method.providerId }
          : {}),
      },
      actor: { kind: "member", memberId: member.id },
      targetMemberId: member.id,
      outcome: "succeeded",
      origin,
    });
    return member;
  }
}

/**
 * Uses an invitation once: the invitee becomes a member with its role, never an admin, with the
 * username, display name and password they chose, and is signed in.
 */
export class AcceptInvitation {
  readonly #inspect: InspectInvitation;
  readonly #joining: InvitationJoining;
  readonly #hasher: PasswordHasher;
  readonly #starter: SessionStarter;
  readonly #transactions: TransactionRunner;

  constructor(dependencies: {
    readonly inspect: InspectInvitation;
    readonly joining: InvitationJoining;
    readonly hasher: PasswordHasher;
    readonly starter: SessionStarter;
    readonly transactions: TransactionRunner;
  }) {
    this.#inspect = dependencies.inspect;
    this.#joining = dependencies.joining;
    this.#hasher = dependencies.hasher;
    this.#starter = dependencies.starter;
    this.#transactions = dependencies.transactions;
  }

  async execute(
    familyId: string,
    acceptance: InvitationAcceptance,
    origin: AuditOrigin,
  ): Promise<SignedIn> {
    const invitation = this.#inspect.execute(familyId, acceptance.token);
    const rejections = passwordRejections(acceptance.password);
    if (rejections.length > 0) throw new PasswordRejected(rejections);
    const passwordHash = await this.#hasher.hash(acceptance.password);

    // Checked again in the transaction: another request may have used it while hashing.
    return this.#transactions.run(() => {
      const member = this.#joining.join(
        invitation,
        acceptance,
        { method: "password", passwordHash },
        origin,
      );
      // Joining asks nothing about the device: it starts an own-device session.
      return this.#starter.start(member, { sharedDevice: false, origin });
    });
  }
}
