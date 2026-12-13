import { randomUUID } from "node:crypto";
import {
  InvalidMemberDetails,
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
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { FamilyDetails, FamilyProfile } from "../ports/family-profile.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { PasswordHasher } from "../ports/password-hasher.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { SetupLinkRepository } from "../ports/setup-link-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { InspectSetupLink, UsableSetupLink } from "./inspect-setup-link.ts";
import type { SecondFactorKeeper } from "./second-factor-keeper.ts";
import type { SessionStarter, SignedIn } from "./session-starter.ts";
import type { TotpEnrolments } from "./totp-enrolment.ts";

/** The name an admin's authenticator app gets at set-up; they may add others with their own. */
export const SETUP_AUTHENTICATOR_NAME = "Authenticator app";

export interface SetupDetails {
  readonly token: string;
  /** The first admin's own; a member added beforehand keeps the ones they were added with. */
  readonly username?: string | undefined;
  readonly displayName?: string | undefined;
  readonly password: string;
  /** The first admin's name for the family; empty or left out for none. */
  readonly familyName?: string | undefined;
  /** The family's time zone, which the first admin confirms. */
  readonly timeZone?: string | undefined;
  /**
   * The authenticator app a first-admin or admin-reset link enrols, as `StartSetupSecondFactor`
   * or `CheckSetupSecondFactor` answered it, with its code.
   */
  readonly secondFactor?: { readonly enrolmentToken: string; readonly code: string } | undefined;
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

interface FirstAdminDetails {
  readonly username: string;
  readonly displayName: string;
  readonly family: FamilyDetails;
}

/**
 * Uses a set-up link once: the first admin becomes a Parent marked admin and gives the family's
 * name and time zone, or a member or a reset admin gets their password, which ends their other
 * sessions and any one-time password's change still due. Either is then signed in. A first admin
 * and a reset admin enrol an authenticator app as well, and get their 10 recovery codes
 * (docs/accounts-and-access/decisions/0005-first-admin.md), in the same transaction.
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
  }) {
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
    const totp = this.#setupTotp(usable, details);
    const rejections = passwordRejections(details.password);
    if (rejections.length > 0) throw new PasswordRejected(rejections);
    const passwordHash = await this.#hasher.hash(details.password);

    // Checked again in the transaction: another request may have used the link while hashing.
    const { signedIn, recoveryCodes, ended } = this.#transactions.run(() => {
      const now = this.#clock.now();
      if (!this.#links.markUsed(familyId, usable.link.id, now)) throw new SetupLinkInvalid();
      const member =
        firstAdmin === null
          ? this.#setPassword(usable, passwordHash)
          : this.#addFirstAdmin(familyId, firstAdmin, passwordHash, now);
      const codes = totp === null ? null : this.#addTotp(member, totp, now, origin);
      const endedSessions = this.#sessions.removeAllForMember(familyId, member.id);
      this.#audit.record({
        type: "setup-link.used",
        details: { purpose: usable.link.purpose },
        actor: { kind: "member", memberId: member.id },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      // Set-up asks nothing about the device: it starts an own-device session.
      return {
        signedIn: this.#starter.start(member, { sharedDevice: false, origin }),
        recoveryCodes: codes,
        ended: endedSessions,
      };
    });
    for (const sessionId of ended) this.#notifier.sessionEnded(sessionId);
    return { signedIn, recoveryCodes };
  }

  /**
   * The authenticator app an admin's link enrols, checked before the link is used: required for a
   * first-admin or admin-reset link, refused for a member's.
   */
  #setupTotp(usable: UsableSetupLink, details: SetupDetails): SetupTotp | null {
    const { secondFactor } = details;
    if (usable.link.purpose === "member") {
      if (secondFactor !== undefined) {
        throw new InvalidMemberDetails("A member's set-up link enrols no second factor.");
      }
      return null;
    }
    if (secondFactor === undefined) {
      throw new InvalidMemberDetails("An admin enrols an authenticator app at set-up.");
    }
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

  /** The admin's only second factor from now on, and their new recovery codes. */
  #addTotp(member: Member, totp: SetupTotp, now: Date, origin: AuditOrigin): string[] {
    const owner = { familyId: member.familyId, memberId: member.id };
    // `reset-admin` removed them already; a factor added since the reset goes too.
    this.#keeper.removeAll(owner);
    const added = this.#keeper.addTotp(owner, {
      secret: totp.secret,
      name: SETUP_AUTHENTICATOR_NAME,
      firstStep: totp.firstStep,
      now,
      origin,
    });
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
    return admin;
  }

  #setPassword(usable: UsableSetupLink, passwordHash: string): Member {
    if (!("member" in usable)) throw new SetupLinkInvalid();
    const { member } = usable;
    this.#members.setPasswordHash(member.familyId, member.id, passwordHash);
    return { ...member, passwordHash, passwordChangeRequired: false };
  }
}
