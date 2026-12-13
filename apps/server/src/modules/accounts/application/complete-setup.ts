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
}

/**
 * Uses a set-up link once: the first admin becomes a Parent marked admin, or a member gets their
 * password, which ends their other sessions and any one-time password's change still due. Either is
 * then signed in.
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
  }) {
    this.#audit = dependencies.audit;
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
    const firstAdmin = usable.link.purpose === "first-admin" ? firstAdminDetails(details) : null;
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

  #addFirstAdmin(
    familyId: string,
    details: { readonly username: string; readonly displayName: string },
    passwordHash: string,
    now: Date,
  ): Member {
    if (this.#members.adminExists(familyId)) throw new SetupLinkInvalid();
    // The second factor and recovery codes 0005 asks of the first admin, and the family name and
    // time zone, are part 4's.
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

function firstAdminDetails(details: SetupDetails): { username: string; displayName: string } {
  if (details.username === undefined || details.displayName === undefined) {
    throw new InvalidMemberDetails("The first admin gives a username and a display name.");
  }
  return {
    username: normalizeUsername(details.username),
    displayName: normalizeDisplayName(details.displayName),
  };
}
