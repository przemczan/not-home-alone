import { randomUUID } from "node:crypto";
import { InvitationInvalid, PasswordRejected } from "../domain/errors.ts";
import { newMember } from "../domain/member.ts";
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

/**
 * Uses an invitation once: the invitee becomes a member with its role, never an admin, with the
 * username, display name and password they chose, and is signed in.
 */
export class AcceptInvitation {
  readonly #inspect: InspectInvitation;
  readonly #invitations: InvitationRepository;
  readonly #members: MemberRepository;
  readonly #hasher: PasswordHasher;
  readonly #starter: SessionStarter;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly inspect: InspectInvitation;
    readonly invitations: InvitationRepository;
    readonly members: MemberRepository;
    readonly hasher: PasswordHasher;
    readonly starter: SessionStarter;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#inspect = dependencies.inspect;
    this.#invitations = dependencies.invitations;
    this.#members = dependencies.members;
    this.#hasher = dependencies.hasher;
    this.#starter = dependencies.starter;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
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
      const now = this.#clock.now();
      const member = newMember({
        id: randomUUID(),
        familyId,
        username: acceptance.username,
        displayName: acceptance.displayName,
        role: invitation.role,
        isAdmin: false,
        passwordHash,
        createdAt: now,
        colour: nextColour(this.#members.colours(familyId)),
      });
      this.#members.add(member);
      if (!this.#invitations.markUsed(familyId, invitation.id, member.id, now)) {
        throw new InvitationInvalid();
      }
      this.#audit.record({
        type: "invitation.accepted",
        details: { invitationId: invitation.id, role: member.role },
        actor: { kind: "member", memberId: member.id },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      // Joining asks nothing about the device: it starts an own-device session.
      return this.#starter.start(member, { sharedDevice: false, origin });
    });
  }
}
