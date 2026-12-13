import { randomUUID } from "node:crypto";
import { NotAllowed, RecentSignInRequired } from "../domain/errors.ts";
import { mayAdd, newMember, type Member, type Role } from "../domain/member.ts";
import { MEMBER_LINK_LIFETIME_MS, setupLinkUrl } from "../domain/setup-link.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { SetupLinkRepository } from "../ports/setup-link-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { IssuedSetupLink } from "./issue-first-admin-setup-link.ts";

/** The signed-in member who acts. */
export interface Actor {
  readonly memberId: string;
  readonly familyId: string;
  readonly role: Role;
  readonly isAdmin: boolean;
  readonly recentSignInUntil: Date;
}

export interface NewMemberDetails {
  readonly username: string;
  readonly displayName: string;
  readonly role: Role;
}

export interface AddedMember {
  readonly member: Member;
  readonly setupLink: IssuedSetupLink;
}

/**
 * Adds a member directly (docs/accounts-and-access/decisions/0004-joining.md), who sets their own
 * password through a one-time set-up link handed over in person. Invitations, by link or email, are
 * part 4's, as are marking and unmarking admins.
 */
export class AddMember {
  readonly #members: MemberRepository;
  readonly #links: SetupLinkRepository;
  readonly #tokens: TokenGenerator;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #publicOrigin: string;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly links: SetupLinkRepository;
    readonly tokens: TokenGenerator;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly publicOrigin: string;
    readonly audit: AuditRecorder;
  }) {
    this.#audit = dependencies.audit;
    this.#members = dependencies.members;
    this.#links = dependencies.links;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#publicOrigin = dependencies.publicOrigin;
  }

  execute(actor: Actor, details: NewMemberDetails, origin: AuditOrigin): AddedMember {
    if (!mayAdd(actor, details.role)) throw new NotAllowed();
    const now = this.#clock.now();
    if (actor.recentSignInUntil.getTime() <= now.getTime()) throw new RecentSignInRequired();

    return this.#transactions.run(() => {
      const member = newMember({
        id: randomUUID(),
        familyId: actor.familyId,
        username: details.username,
        displayName: details.displayName,
        role: details.role,
        isAdmin: false,
        passwordHash: null,
        createdAt: now,
      });
      this.#members.add(member);
      const token = this.#tokens.newToken();
      const expiresAt = new Date(now.getTime() + MEMBER_LINK_LIFETIME_MS);
      this.#links.add({
        id: randomUUID(),
        familyId: actor.familyId,
        tokenHash: this.#tokens.hashOf(token),
        purpose: "member",
        memberId: member.id,
        createdBy: actor.memberId,
        expiresAt,
        usedAt: null,
      });
      this.#audit.record({
        type: "setup-link.issued",
        details: { purpose: "member", expiresAt: expiresAt.toISOString() },
        actor: { kind: "member", memberId: actor.memberId },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      return { member, setupLink: { url: setupLinkUrl(this.#publicOrigin, token), expiresAt } };
    });
  }
}
