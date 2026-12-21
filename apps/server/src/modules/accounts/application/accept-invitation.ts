import { randomUUID } from "node:crypto";
import {
  InvalidMemberDetails,
  InvitationInvalid,
  PasskeyFailed,
  PasswordRejected,
} from "../domain/errors.ts";
import type { Invitation } from "../domain/invitation.ts";
import { newMember, type Member } from "../domain/member.ts";
import { passwordRejections } from "../domain/password-rules.ts";
import { nextColour } from "../domain/profile.ts";
import type { WebauthnChallengeKey } from "../domain/sign-in-methods.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { InvitationRepository } from "../ports/invitation-repository.ts";
import type { MemberProfilesChanged } from "../ports/member-profiles-changed.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { MembersChangedPublisher } from "../ports/members-changed-publisher.ts";
import type { VerifiedPasskey } from "../ports/passkey-verifier.ts";
import type { PasswordHasher } from "../ports/password-hasher.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { SETUP_PASSKEY_NAME, type NewPasskeyAnswer } from "./complete-setup.ts";
import type { InspectInvitation } from "./inspect-invitation.ts";
import type { PasskeyCeremonies } from "./passkey-ceremonies.ts";
import type { SecondFactorKeeper } from "./second-factor-keeper.ts";
import type { SessionStarter, SignedIn } from "./session-starter.ts";

export interface InvitationAcceptance {
  readonly token: string;
  readonly username: string;
  readonly displayName: string;
  /** Required unless `passkey` is given; exactly one of them. */
  readonly password?: string | undefined;
  /** A passkey instead of a password, made with `StartJoinPasskey`'s options. */
  readonly passkey?: NewPasskeyAnswer | undefined;
  /** The WebAuthn challenge `StartJoinPasskey` stored, as its cookie names it. */
  readonly webauthnChallenge?: WebauthnChallengeKey | undefined;
}

/**
 * How the invitee will sign in: a password's hash, a passkey added right after, or an SSO provider
 * linked right after.
 */
export type JoiningMethod =
  | { readonly method: "password"; readonly passwordHash: string }
  | { readonly method: "passkey" }
  | { readonly method: "sso"; readonly providerId: string };

/**
 * Makes the invitee a member with the invitation's role, never an admin, and uses the invitation
 * up, inside the caller's transaction: joining with a password and with an SSO provider
 * (docs/accounts-and-access/decisions/0004-joining.md) share it. The modules hear of the new
 * member in the same transaction (docs/modules/decisions/0014-member-change-hooks.md).
 */
export class InvitationJoining {
  readonly #invitations: InvitationRepository;
  readonly #members: MemberRepository;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #profilesChanged: MemberProfilesChanged;

  constructor(dependencies: {
    readonly invitations: InvitationRepository;
    readonly members: MemberRepository;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
    readonly profilesChanged: MemberProfilesChanged;
  }) {
    this.#invitations = dependencies.invitations;
    this.#members = dependencies.members;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#profilesChanged = dependencies.profilesChanged;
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
    this.#profilesChanged.changed(familyId, [member.id]);
    this.#audit.record({
      type: "invitation.accepted",
      details: {
        invitationId: invitation.id,
        role: member.role,
        ...(method.method === "sso"
          ? { method: "sso" as const, providerId: method.providerId }
          : method.method === "passkey"
            ? { method: "passkey" as const }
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
 * username, display name and password or passkey they chose, and is signed in. One who chose a
 * passkey has no password; it is a sign-in method only, and brings no recovery codes.
 */
export class AcceptInvitation {
  readonly #inspect: InspectInvitation;
  readonly #joining: InvitationJoining;
  readonly #hasher: PasswordHasher;
  readonly #starter: SessionStarter;
  readonly #transactions: TransactionRunner;
  readonly #passkeys: PasskeyCeremonies;
  readonly #keeper: SecondFactorKeeper;
  readonly #clock: Clock;
  readonly #membersChanged: MembersChangedPublisher;

  constructor(dependencies: {
    readonly inspect: InspectInvitation;
    readonly joining: InvitationJoining;
    readonly hasher: PasswordHasher;
    readonly starter: SessionStarter;
    readonly transactions: TransactionRunner;
    readonly passkeys: PasskeyCeremonies;
    readonly keeper: SecondFactorKeeper;
    readonly clock: Clock;
    readonly membersChanged: MembersChangedPublisher;
  }) {
    this.#membersChanged = dependencies.membersChanged;
    this.#passkeys = dependencies.passkeys;
    this.#keeper = dependencies.keeper;
    this.#clock = dependencies.clock;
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
    const { password, passkey } = acceptance;
    if ((password === undefined) === (passkey === undefined)) {
      throw new InvalidMemberDetails("Join with either a password or a passkey.");
    }
    if (password !== undefined) {
      const rejections = passwordRejections(password);
      if (rejections.length > 0) throw new PasswordRejected(rejections);
    }
    const verified =
      passkey === undefined ? null : await this.#joinPasskey(invitation, acceptance, passkey);
    const passwordHash = password === undefined ? null : await this.#hasher.hash(password);

    // Checked again in the transaction: another request may have used it while hashing.
    const signedIn = this.#transactions.run(() => {
      const member = this.#joining.join(
        invitation,
        acceptance,
        passwordHash === null ? { method: "passkey" } : { method: "password", passwordHash },
        origin,
      );
      if (verified !== null) {
        this.#passkeys.keepUserHandle(member, verified.userHandle);
        this.#keeper.addPasskey(
          { familyId: member.familyId, memberId: member.id, isAdmin: member.isAdmin },
          { verified: verified.passkey, name: SETUP_PASSKEY_NAME, now: this.#clock.now(), origin },
        );
      }
      // Joining asks nothing about the device: it starts an own-device session.
      return this.#starter.start(member, { sharedDevice: false, origin });
    });
    this.#membersChanged.membersChanged(familyId);
    return signedIn;
  }

  /**
   * The invitee's passkey, verified against the challenge `StartJoinPasskey` bound to this
   * invitation. Throws `PasskeyFailed`.
   */
  async #joinPasskey(
    invitation: Invitation,
    acceptance: InvitationAcceptance,
    passkey: NewPasskeyAnswer,
  ): Promise<{ readonly passkey: VerifiedPasskey; readonly userHandle: Buffer | null }> {
    const challenge = this.#passkeys.use(invitation.familyId, acceptance.webauthnChallenge, "join");
    if (challenge.invitationId !== invitation.id) throw new PasskeyFailed("challenge-invalid");
    return {
      passkey: await this.#passkeys.verifyRegistration(
        invitation.familyId,
        challenge,
        passkey.response,
      ),
      userHandle: challenge.userHandle,
    };
  }
}
