import { randomUUID } from "node:crypto";
import { mayAdd, newMember, type Member, type Role } from "../domain/member.ts";
import { nextColour } from "../domain/profile.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberProfilesChanged } from "../ports/member-profiles-changed.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { MembersChangedPublisher } from "../ports/members-changed-publisher.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertAllowed, assertRecentSignIn, type Actor } from "./actor.ts";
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
 * password through a one-time set-up link handed over in person. The modules hear of the new
 * member in the same transaction (docs/modules/decisions/0014-member-change-hooks.md).
 */
export class AddMember {
  readonly #members: MemberRepository;
  readonly #setupLinks: MemberSetupLinks;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #profilesChanged: MemberProfilesChanged;
  readonly #membersChanged: MembersChangedPublisher;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly setupLinks: MemberSetupLinks;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
    readonly profilesChanged: MemberProfilesChanged;
    readonly membersChanged: MembersChangedPublisher;
  }) {
    this.#members = dependencies.members;
    this.#setupLinks = dependencies.setupLinks;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#profilesChanged = dependencies.profilesChanged;
    this.#membersChanged = dependencies.membersChanged;
  }

  execute(actor: Actor, details: NewMemberDetails, origin: AuditOrigin): AddedMember {
    assertAllowed(actor, (acting) => mayAdd(acting, details.role));
    const now = this.#clock.now();
    assertRecentSignIn(actor, now);

    const added = this.#transactions.run(() => {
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
      this.#profilesChanged.changed(member.familyId, [member.id]);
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
    this.#membersChanged.membersChanged(actor.familyId);
    return added;
  }
}
