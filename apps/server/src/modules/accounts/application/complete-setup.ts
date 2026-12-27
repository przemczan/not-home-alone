import { randomUUID } from "node:crypto";
import {
  InvalidMemberDetails,
  PasskeyFailed,
  PasswordRejected,
  SecondFactorFailed,
  SetupLinkInvalid,
} from "../domain/errors.ts";
import {
  newMember,
  normalizeDisplayName,
  normalizeUsername,
  type Member,
} from "../domain/member.ts";
import { passwordRejections } from "../domain/password-rules.ts";
import { nextColour } from "../domain/profile.ts";
import type { WebauthnChallenge, WebauthnChallengeKey } from "../domain/sign-in-methods.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { FamilyDetails, FamilyProfile } from "../ports/family-profile.ts";
import type { MemberProfilesChanged } from "../ports/member-profiles-changed.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { MembersChangedPublisher } from "../ports/members-changed-publisher.ts";
import type { PasskeyRegistration, VerifiedPasskey } from "../ports/passkey-verifier.ts";
import type { PasswordHasher } from "../ports/password-hasher.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { SetupLinkRepository } from "../ports/setup-link-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { AdminEnrolments } from "./admin-enrolments.ts";
import type { InspectSetupLink, UsableSetupLink } from "./inspect-setup-link.ts";
import type { PasskeyCeremonies } from "./passkey-ceremonies.ts";
import type { SecondFactorKeeper } from "./second-factor-keeper.ts";
import type { AssistantEnder } from "./assistant-ender.ts";
import type { SessionStarter, SignedIn } from "./session-starter.ts";
import type { TotpEnrolments } from "./totp-enrolment.ts";

/** The name an admin's authenticator app gets at set-up; they may add others with their own. */
export const SETUP_AUTHENTICATOR_NAME = "Authenticator app";
/** The name a passkey added at set-up or on joining gets; the member may rename it. */
export const SETUP_PASSKEY_NAME = "Passkey";

/** A new passkey from `navigator.credentials.create()`, made with a set-up link's options. */
export interface NewPasskeyAnswer {
  readonly response: PasskeyRegistration;
}

export interface SetupDetails {
  readonly token: string;
  /** The first admin's own; a member added beforehand keeps the ones they were added with. */
  readonly username?: string | undefined;
  readonly displayName?: string | undefined;
  /** Required, except for a member's link given `passkey` instead. */
  readonly password?: string | undefined;
  /** A member's link only: a passkey instead of a password, which leaves them with none. */
  readonly passkey?: NewPasskeyAnswer | undefined;
  /** The first admin's name for the family; empty or left out for none. */
  readonly familyName?: string | undefined;
  /** The family's time zone, which the first admin confirms. */
  readonly timeZone?: string | undefined;
  /**
   * The second factor a first-admin or admin-reset link enrols: an authenticator app, as
   * `StartSetupSecondFactor` or `CheckSetupSecondFactor` answered it, with its code, or a passkey.
   * Optional in demo mode, where no admin needs one.
   */
  readonly secondFactor?:
    | { readonly enrolmentToken: string; readonly code: string }
    | { readonly passkey: NewPasskeyAnswer }
    | undefined;
  /** The WebAuthn challenge `StartSetupPasskey` stored, as its cookie names it. */
  readonly webauthnChallenge?: WebauthnChallengeKey | undefined;
}

/** The member set up and signed in, with an admin's recovery codes, shown only this once. */
export interface CompletedSetup {
  readonly signedIn: SignedIn;
  /** Null when the link enrolled no second factor. */
  readonly recoveryCodes: string[] | null;
}

/** An authenticator app whose code was right, to add with the member. */
interface SetupTotp {
  readonly secret: Uint8Array;
  readonly firstStep: number;
}

/** A passkey verified against the link's challenge, with the user handle it was made for. */
interface SetupPasskey {
  readonly verified: VerifiedPasskey;
  readonly userHandle: Buffer | null;
}

/**
 * What the link adds besides the member's password: their passkey, an admin's second factor, or
 * in demo mode none for an admin, which still clears what they had.
 */
type SetupAddition =
  | { readonly kind: "member-passkey" }
  | { readonly kind: "admin-totp"; readonly totp: SetupTotp }
  | { readonly kind: "admin-passkey" }
  | { readonly kind: "admin-none" }
  | null;

interface FirstAdminDetails {
  readonly username: string;
  readonly displayName: string;
  readonly family: FamilyDetails;
}

/**
 * Uses a set-up link once: the first admin becomes a Parent marked admin and gives the family's
 * name and time zone, or a member or a reset admin gets their password, which ends their other
 * sessions and any one-time password's change still due; a member may set a passkey instead,
 * which leaves them with no password. Either is then signed in. A first admin and a reset admin
 * enrol an authenticator app or a passkey as well, and get their 10 recovery codes
 * (docs/accounts-and-access/decisions/0005-first-admin.md), in the same transaction; in demo mode
 * they may skip it (docs/accounts-and-access/decisions/0028-demo-mode.md). The modules
 * hear of a first admin who joins the family in it too
 * (docs/modules/decisions/0014-member-change-hooks.md).
 */
export class CompleteSetup {
  readonly #inspect: InspectSetupLink;
  readonly #members: MemberRepository;
  readonly #links: SetupLinkRepository;
  readonly #sessions: SessionRepository;
  readonly #notifier: SessionEndedNotifier;
  readonly #hasher: PasswordHasher;
  readonly #starter: SessionStarter;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #family: FamilyProfile;
  readonly #enrolments: TotpEnrolments;
  readonly #keeper: SecondFactorKeeper;
  readonly #passkeys: PasskeyCeremonies;
  readonly #profilesChanged: MemberProfilesChanged;
  readonly #adminEnrolments: Pick<AdminEnrolments, "required">;
  readonly #membersChanged: MembersChangedPublisher;
  readonly #assistants: AssistantEnder;

  constructor(dependencies: {
    readonly inspect: InspectSetupLink;
    readonly members: MemberRepository;
    readonly links: SetupLinkRepository;
    readonly sessions: SessionRepository;
    readonly notifier: SessionEndedNotifier;
    readonly hasher: PasswordHasher;
    readonly starter: SessionStarter;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
    readonly family: FamilyProfile;
    readonly enrolments: TotpEnrolments;
    readonly keeper: SecondFactorKeeper;
    readonly passkeys: PasskeyCeremonies;
    readonly profilesChanged: MemberProfilesChanged;
    readonly adminEnrolments: Pick<AdminEnrolments, "required">;
    readonly membersChanged: MembersChangedPublisher;
    readonly assistants: AssistantEnder;
  }) {
    this.#adminEnrolments = dependencies.adminEnrolments;
    this.#membersChanged = dependencies.membersChanged;
    this.#assistants = dependencies.assistants;
    this.#passkeys = dependencies.passkeys;
    this.#profilesChanged = dependencies.profilesChanged;
    this.#enrolments = dependencies.enrolments;
    this.#keeper = dependencies.keeper;
    this.#audit = dependencies.audit;
    this.#family = dependencies.family;
    this.#inspect = dependencies.inspect;
    this.#members = dependencies.members;
    this.#links = dependencies.links;
    this.#sessions = dependencies.sessions;
    this.#notifier = dependencies.notifier;
    this.#hasher = dependencies.hasher;
    this.#starter = dependencies.starter;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
  }

  async execute(
    familyId: string,
    details: SetupDetails,
    origin: AuditOrigin,
  ): Promise<CompletedSetup> {
    const usable = this.#inspect.execute(familyId, details.token);
    const firstAdmin =
      usable.link.purpose === "first-admin" ? this.#firstAdminDetails(details) : null;
    const addition = this.#setupAddition(usable, details);
    const password = addition?.kind === "member-passkey" ? null : details.password;
    if (password === undefined) throw new InvalidMemberDetails("Set a password.");
    if (password !== null) {
      const rejections = passwordRejections(password);
      if (rejections.length > 0) throw new PasswordRejected(rejections);
    }
    const passkey = await this.#setupPasskey(familyId, usable, details, addition);
    const passwordHash = password === null ? null : await this.#hasher.hash(password);

    // Checked again in the transaction: another request may have used the link while hashing.
    const { signedIn, recoveryCodes, ended } = this.#transactions.run(() => {
      const now = this.#clock.now();
      if (!this.#links.markUsed(familyId, usable.link.id, now)) throw new SetupLinkInvalid();
      const member =
        firstAdmin === null
          ? this.#setPassword(usable, passwordHash)
          : this.#addFirstAdmin(familyId, firstAdmin, adminPasswordHash(passwordHash), now);
      const codes = this.#addSecondFactor(member, addition, passkey, now, origin);
      const endedSessions = this.#sessions.removeAllForMember(familyId, member.id);
      this.#audit.record({
        type: "setup-link.used",
        details: { purpose: usable.link.purpose },
        actor: { kind: "member", memberId: member.id },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      this.#assistants.endAllOf(
        { familyId, memberId: member.id },
        { actor: { kind: "member", memberId: member.id }, origin },
      );
      // Set-up asks nothing about the device: it starts an own-device session.
      return {
        signedIn: this.#starter.start(member, { sharedDevice: false, origin }),
        recoveryCodes: codes,
        ended: endedSessions,
      };
    });
    for (const sessionId of ended) this.#notifier.sessionEnded(sessionId);
    // The member joined, or their set-up is no longer pending.
    this.#membersChanged.membersChanged(familyId);
    return { signedIn, recoveryCodes };
  }

  /**
   * What the link adds besides a password, checked before the link is used: a member's passkey
   * instead of their password, exactly one of them; an admin's second factor, required for a
   * first-admin or admin-reset link unless in demo mode, refused for a member's.
   */
  #setupAddition(usable: UsableSetupLink, details: SetupDetails): SetupAddition {
    const { secondFactor } = details;
    if (usable.link.purpose === "member") {
      if (secondFactor !== undefined) {
        throw new InvalidMemberDetails("A member's set-up link enrols no second factor.");
      }
      if ((details.password === undefined) === (details.passkey === undefined)) {
        throw new InvalidMemberDetails("Set either a password or a passkey.");
      }
      return details.passkey === undefined ? null : { kind: "member-passkey" };
    }
    if (details.passkey !== undefined) {
      throw new InvalidMemberDetails(
        "An admin sets a password, and may add a passkey as their second factor.",
      );
    }
    if (secondFactor === undefined) {
      if (!this.#adminEnrolments.required) return { kind: "admin-none" };
      throw new InvalidMemberDetails(
        "An admin enrols an authenticator app or a passkey at set-up.",
      );
    }
    if ("passkey" in secondFactor) return { kind: "admin-passkey" };
    return { kind: "admin-totp", totp: this.#setupTotp(usable, secondFactor) };
  }

  /** The authenticator app an admin's link enrols, its code checked. */
  #setupTotp(
    usable: UsableSetupLink,
    secondFactor: { readonly enrolmentToken: string; readonly code: string },
  ): SetupTotp {
    const enrolment = this.#enrolments.open(
      { kind: "setup-link", linkId: usable.link.id },
      secondFactor.enrolmentToken,
    );
    if (enrolment === null) {
      throw new SecondFactorFailed("enrolment-expired", { duringSignIn: false });
    }
    const firstStep = this.#enrolments.matchingStep(enrolment, secondFactor.code);
    if (firstStep === null) throw new SecondFactorFailed("wrong-code", { duringSignIn: false });
    return { secret: enrolment.secret, firstStep };
  }

  /**
   * The passkey the link adds, verified against the challenge `StartSetupPasskey` bound to this
   * link, before the link is used. Throws `PasskeyFailed`.
   */
  async #setupPasskey(
    familyId: string,
    usable: UsableSetupLink,
    details: SetupDetails,
    addition: SetupAddition,
  ): Promise<SetupPasskey | null> {
    const answer =
      addition?.kind === "member-passkey"
        ? details.passkey
        : addition?.kind === "admin-passkey" &&
            details.secondFactor !== undefined &&
            "passkey" in details.secondFactor
          ? details.secondFactor.passkey
          : undefined;
    if (answer === undefined) return null;
    const challenge: WebauthnChallenge = this.#passkeys.use(
      familyId,
      details.webauthnChallenge,
      "setup",
    );
    if (challenge.setupLinkId !== usable.link.id) throw new PasskeyFailed("challenge-invalid");
    const verified = await this.#passkeys.verifyRegistration(familyId, challenge, answer.response);
    return { verified, userHandle: challenge.userHandle };
  }

  /**
   * Adds what the link enrols: a member's passkey, or an admin's only second factor from now on,
   * which brings their new recovery codes; answers the codes, null when none came.
   */
  #addSecondFactor(
    member: Member,
    addition: SetupAddition,
    passkey: SetupPasskey | null,
    now: Date,
    origin: AuditOrigin,
  ): string[] | null {
    if (addition === null) return null;
    const owner = { familyId: member.familyId, memberId: member.id, isAdmin: member.isAdmin };
    if (addition.kind === "member-passkey") {
      if (passkey === null) throw new Error("A member's passkey came unverified");
      this.#passkeys.keepUserHandle(member, passkey.userHandle);
      return this.#keeper.addPasskey(owner, {
        verified: passkey.verified,
        name: SETUP_PASSKEY_NAME,
        now,
        origin,
      }).recoveryCodes;
    }
    // `reset-admin` removed them already; a factor added since the reset goes too.
    this.#keeper.removeAll(owner);
    if (addition.kind === "admin-none") return null;
    let added;
    if (addition.kind === "admin-totp") {
      added = this.#keeper.addTotp(owner, {
        secret: addition.totp.secret,
        name: SETUP_AUTHENTICATOR_NAME,
        firstStep: addition.totp.firstStep,
        now,
        origin,
      });
    } else {
      if (passkey === null) throw new Error("An admin's passkey came unverified");
      this.#passkeys.keepUserHandle(member, passkey.userHandle);
      added = this.#keeper.addPasskey(owner, {
        verified: passkey.verified,
        name: SETUP_PASSKEY_NAME,
        now,
        origin,
      });
    }
    if (added.recoveryCodes === null) throw new Error("A first second factor came without codes");
    return added.recoveryCodes;
  }

  #firstAdminDetails(details: SetupDetails): FirstAdminDetails {
    if (details.username === undefined || details.displayName === undefined) {
      throw new InvalidMemberDetails("The first admin gives a username and a display name.");
    }
    if (details.timeZone === undefined) {
      throw new InvalidMemberDetails("The first admin confirms the family's time zone.");
    }
    if (!this.#family.isKnownTimeZone(details.timeZone)) {
      throw new InvalidMemberDetails(`${details.timeZone} isn't a time zone the server knows.`);
    }
    return {
      username: normalizeUsername(details.username),
      displayName: normalizeDisplayName(details.displayName),
      family: { name: details.familyName ?? null, timeZone: details.timeZone },
    };
  }

  #addFirstAdmin(
    familyId: string,
    details: FirstAdminDetails,
    passwordHash: string,
    now: Date,
  ): Member {
    if (this.#members.adminExists(familyId)) throw new SetupLinkInvalid();
    this.#family.change(details.family);
    const admin = newMember({
      id: randomUUID(),
      familyId,
      username: details.username,
      displayName: details.displayName,
      role: "parent",
      isAdmin: true,
      passwordHash,
      createdAt: now,
      colour: nextColour(this.#members.colours(familyId)),
    });
    this.#members.add(admin);
    this.#profilesChanged.changed(familyId, [admin.id]);
    return admin;
  }

  /** Sets the member's password, or with null, for a member who chose a passkey, removes it. */
  #setPassword(usable: UsableSetupLink, passwordHash: string | null): Member {
    if (!("member" in usable)) throw new SetupLinkInvalid();
    const { member } = usable;
    if (passwordHash === null) {
      this.#members.clearPassword(member.familyId, member.id);
    } else {
      this.#members.setPasswordHash(member.familyId, member.id, passwordHash);
    }
    return { ...member, passwordHash, passwordChangeRequired: false };
  }
}

/** An admin's link always sets a password; only a member's may set a passkey instead. */
function adminPasswordHash(passwordHash: string | null): string {
  if (passwordHash === null) throw new Error("An admin's set-up came without a password");
  return passwordHash;
}
