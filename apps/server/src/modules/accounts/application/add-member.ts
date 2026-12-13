import { randomUUID } from "node:crypto";
import { NotAllowed } from "../domain/errors.ts";
import { mayAdd, newMember, type Member, type Role } from "../domain/member.ts";
import { nextColour } from "../domain/profile.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, type Actor } from "./actor.ts";
import type { IssuedSetupLink } from "./issue-first-admin-setup-link.ts";
import type { MemberSetupLinks } from "./member-setup-links.ts";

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
 * password through a one-time set-up link handed over in person.
 */
export class AddMember {
  readonly #members: MemberRepository;
  readonly #setupLinks: MemberSetupLinks;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly setupLinks: MemberSetupLinks;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#members = dependencies.members;
    this.#setupLinks = dependencies.setupLinks;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  execute(actor: Actor, details: NewMemberDetails, origin: AuditOrigin): AddedMember {
    if (!mayAdd(actor, details.role)) throw new NotAllowed();
    const now = this.#clock.now();
    assertRecentSignIn(actor, now);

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
        colour: nextColour(this.#members.colours(actor.familyId)),
      });
      this.#members.add(member);
      this.#audit.record({
        type: "member.added",
        details: { role: member.role },
        actor: { kind: "member", memberId: actor.memberId },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      const setupLink = this.#setupLinks.issue(actor, member, "added", origin);
      return { member, setupLink };
    });
  }
}
