import { LastAdmin, MemberNotFound, NotAllowed } from "../domain/errors.ts";
import { mayLeave, mayRemove, removedUsername, type Member } from "../domain/member.ts";
import type { AuditOrigin, AuditRecorder, MemberRemovedBy } from "../ports/audit-recorder.ts";
import type { AvatarFiles } from "../ports/avatar-files.ts";
import type { Clock } from "../ports/clock.ts";
import type { EmailConfirmationRepository } from "../ports/email-confirmation-repository.ts";
import type { InvitationRepository } from "../ports/invitation-repository.ts";
import type { MemberDataRemover } from "../ports/member-data-remover.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { MembersChangedPublisher } from "../ports/members-changed-publisher.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { SetupLinkRepository } from "../ports/setup-link-repository.ts";
import type { SsoFlowRepository, SsoLinkRepository } from "../ports/sso-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertAllowed, assertRecentSignIn, memberToManage, type Actor } from "./actor.ts";
import type { AssistantEnder } from "./assistant-ender.ts";
import type { SecondFactorKeeper } from "./second-factor-keeper.ts";

export interface MemberRemoverDependencies {
  readonly members: MemberRepository;
  readonly sessions: SessionRepository;
  readonly keeper: Pick<SecondFactorKeeper, "removeAll">;
  readonly ssoLinks: Pick<SsoLinkRepository, "removeAllForMember">;
  readonly ssoFlows: Pick<SsoFlowRepository, "removeAllForMember">;
  readonly links: Pick<SetupLinkRepository, "removeAllForMember">;
  readonly emailConfirmations: Pick<EmailConfirmationRepository, "removeForMember">;
  readonly invitations: Pick<InvitationRepository, "revokeOpenCreatedBy">;
  readonly avatarFiles: Pick<AvatarFiles, "deleteInTransaction">;
  /** The member's data the platform and the modules keep. */
  readonly memberData: MemberDataRemover;
  readonly notifier: SessionEndedNotifier;
  readonly membersChanged: MembersChangedPublisher;
  readonly transactions: TransactionRunner;
  readonly clock: Clock;
  readonly audit: AuditRecorder;
  readonly assistants: AssistantEnder;
}

/**
 * Removes a member (docs/accounts-and-access/decisions/0014-leaving-and-removing.md), for
 * {@link LeaveFamily} and {@link RemoveMember}. In one transaction: every module's member-removed
 * handler, then the member's sessions, sign-in methods, set-up links, open invitations and avatar,
 * and their row is cleared to their display name and colour, marked removed. Files go from disk and
 * the member's open screens sign out only once it commits.
 */
export class MemberRemover {
  readonly #dependencies: MemberRemoverDependencies;

  constructor(dependencies: MemberRemoverDependencies) {
    this.#dependencies = dependencies;
  }

  /**
   * `target` reads the member to remove inside the transaction, checking whatever its use case
   * needs, so no change can slip in between the checks and the removal.
   */
  async remove(
    actor: Actor,
    target: (now: Date) => Member,
    by: MemberRemovedBy,
    origin: AuditOrigin,
  ): Promise<void> {
    const { members, transactions, clock, notifier, membersChanged } = this.#dependencies;
    const now = clock.now();
    const { familyId, data, endedSessions } = transactions.run(() => {
      assertRecentSignIn(actor, now);
      const member = target(now);
      if (isLastAdmin(members, member)) throw new LastAdmin();
      return {
        familyId: member.familyId,
        ...this.#removeInTransaction(actor, member, by, now, origin),
      };
    });
    await data.afterCommit();
    for (const sessionId of endedSessions) notifier.sessionEnded(sessionId);
    membersChanged.membersChanged(familyId);
  }

  #removeInTransaction(
    actor: Actor,
    member: Member,
    by: MemberRemovedBy,
    now: Date,
    origin: AuditOrigin,
  ) {
    const deps = this.#dependencies;
    const { familyId, id: memberId } = member;
    const data = deps.memberData.remove(familyId, memberId);
    const endedSessions = deps.sessions.removeAllForMember(familyId, memberId);
    deps.keeper.removeAll({ familyId, memberId });
    deps.ssoLinks.removeAllForMember(familyId, memberId);
    deps.ssoFlows.removeAllForMember(familyId, memberId);
    deps.links.removeAllForMember(familyId, memberId);
    deps.emailConfirmations.removeForMember(familyId, memberId);
    deps.invitations.revokeOpenCreatedBy(familyId, memberId, now);
    const avatar = member.avatarFileId === null ? [] : [member.avatarFileId];
    deps.avatarFiles.deleteInTransaction(familyId, avatar);
    deps.members.markRemoved(familyId, memberId, removedUsername(memberId), now);
    deps.audit.record({
      type: "member.removed",
      details: {
        by,
        sessionsEnded: endedSessions.length,
        filesRemoved: data.filesRemoved + avatar.length,
      },
      actor: { kind: "member", memberId: actor.memberId },
      targetMemberId: memberId,
      outcome: "succeeded",
      origin,
    });
    deps.assistants.endAllOf(
      { familyId, memberId },
      { actor: { kind: "member", memberId: actor.memberId }, origin },
    );
    return { data, endedSessions };
  }
}

/** A disabled admin counts for none already, so removing them leaves the count as it is. */
function isLastAdmin(members: MemberRepository, member: Member): boolean {
  return member.isAdmin && member.disabledAt === null && members.countAdmins(member.familyId) <= 1;
}

/**
 * A Parent deletes their own account (docs/accounts-and-access/decisions/0014-leaving-and-removing.md):
 * a Child can't, nor can the family's last admin.
 */
export class LeaveFamily {
  readonly #remover: MemberRemover;
  readonly #members: MemberRepository;

  constructor(dependencies: {
    readonly remover: MemberRemover;
    readonly members: MemberRepository;
  }) {
    this.#remover = dependencies.remover;
    this.#members = dependencies.members;
  }

  execute(actor: Actor, origin: AuditOrigin): Promise<void> {
    return this.#remover.remove(
      actor,
      () => {
        const member = this.#members.findById(actor.familyId, actor.memberId);
        if (member === undefined) throw new MemberNotFound();
        if (!mayLeave(member)) throw new NotAllowed();
        return member;
      },
      "self",
      origin,
    );
  }
}

/**
 * A Parent removes a Child, and an admin anyone else
 * (docs/accounts-and-access/decisions/0014-leaving-and-removing.md); never themselves, who leave
 * through {@link LeaveFamily}. Removing the family's last admin is refused.
 */
export class RemoveMember {
  readonly #remover: MemberRemover;
  readonly #members: MemberRepository;

  constructor(dependencies: {
    readonly remover: MemberRemover;
    readonly members: MemberRepository;
  }) {
    this.#remover = dependencies.remover;
    this.#members = dependencies.members;
  }

  execute(actor: Actor, memberId: string, origin: AuditOrigin): Promise<void> {
    // Checked before reading the member, so a Child learns nothing of who is in the family.
    assertAllowed(actor, (acting) => acting.role === "parent");
    return this.#remover.remove(
      actor,
      () => memberToManage(this.#members, actor, memberId, mayRemove),
      "manager",
      origin,
    );
  }
}
