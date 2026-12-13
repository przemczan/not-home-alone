import { randomUUID } from "node:crypto";
import { InvalidMemberDetails, PasswordRejected, SetupLinkInvalid } from "../domain/errors.ts";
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
import type { SessionStarter, SignedIn } from "./session-starter.ts";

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
}

interface FirstAdminDetails {
  readonly username: string;
  readonly displayName: string;
  readonly family: FamilyDetails;
}

/**
 * Uses a set-up link once: the first admin becomes a Parent marked admin and gives the family's
 * name and time zone, or a member or a reset admin gets their password, which ends their other
 * sessions and any one-time password's change still due. Either is then signed in.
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
  }) {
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

  async execute(familyId: string, details: SetupDetails, origin: AuditOrigin): Promise<SignedIn> {
    const usable = this.#inspect.execute(familyId, details.token);
    const firstAdmin =
      usable.link.purpose === "first-admin" ? this.#firstAdminDetails(details) : null;
    const rejections = passwordRejections(details.password);
    if (rejections.length > 0) throw new PasswordRejected(rejections);
    const passwordHash = await this.#hasher.hash(details.password);

    // Checked again in the transaction: another request may have used the link while hashing.
    const { signedIn, ended } = this.#transactions.run(() => {
      const now = this.#clock.now();
      if (!this.#links.markUsed(familyId, usable.link.id, now)) throw new SetupLinkInvalid();
      const member =
        firstAdmin === null
          ? this.#setPassword(usable, passwordHash)
          : this.#addFirstAdmin(familyId, firstAdmin, passwordHash, now);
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
        ended: endedSessions,
      };
    });
    for (const sessionId of ended) this.#notifier.sessionEnded(sessionId);
    return signedIn;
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
    // The second factor and recovery codes 0005 asks of the first admin come with their own build.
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
