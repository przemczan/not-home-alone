import { randomUUID } from "node:crypto";
import { NotAnAdmin } from "../domain/errors.ts";
import type { Member } from "../domain/member.ts";
import { ADMIN_RESET_LINK_LIFETIME_MS, setupLinkUrl } from "../domain/setup-link.ts";
import type { AdminResetPart, AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { SecondFactorResetter } from "../ports/second-factor-resetter.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { SetupLinkRepository } from "../ports/setup-link-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { IssuedSetupLink } from "./issue-first-admin-setup-link.ts";

/**
 * The server's `reset-admin <username>`, the last way back for a locked-out admin
 * (docs/installation/decisions/0011-admin-commands.md,
 * docs/accounts-and-access/decisions/0024-server-commands-in-audit-log.md). In one transaction it
 * removes the admin's password and second factor, ends their sessions, voids their older unused
 * links and issues a one-time, 1-hour link where they set a new password; one `admin.reset` entry
 * by the server command records it, never with the link.
 */
export class ResetAdmin {
  readonly #members: MemberRepository;
  readonly #sessions: SessionRepository;
  readonly #links: SetupLinkRepository;
  readonly #secondFactors: SecondFactorResetter;
  readonly #notifier: SessionEndedNotifier;
  readonly #tokens: TokenGenerator;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #publicOrigin: string;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly sessions: SessionRepository;
    readonly links: SetupLinkRepository;
    readonly secondFactors: SecondFactorResetter;
    readonly notifier: SessionEndedNotifier;
    readonly tokens: TokenGenerator;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly publicOrigin: string;
    readonly audit: AuditRecorder;
  }) {
    this.#members = dependencies.members;
    this.#sessions = dependencies.sessions;
    this.#links = dependencies.links;
    this.#secondFactors = dependencies.secondFactors;
    this.#notifier = dependencies.notifier;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#publicOrigin = dependencies.publicOrigin;
    this.#audit = dependencies.audit;
  }

  /** Throws `NotAnAdmin` for an unknown username, a member who isn't an admin, or a disabled one. */
  execute(familyId: string, username: string, origin: AuditOrigin): IssuedSetupLink {
    const { link, ended } = this.#transactions.run(() => {
      const admin = this.#enabledAdmin(familyId, username);
      this.#members.clearPassword(familyId, admin.id);
      const reset: AdminResetPart[] = ["password"];
      if (this.#secondFactors.resetFor(familyId, admin.id)) reset.push("second-factor");
      const endedSessions = this.#sessions.removeAllForMember(familyId, admin.id);
      const issued = this.#issueLink(familyId, admin.id);
      this.#audit.record({
        type: "admin.reset",
        details: { reset, sessionsEnded: endedSessions.length },
        actor: { kind: "server-command" },
        targetMemberId: admin.id,
        outcome: "succeeded",
        origin,
      });
      // Part 5 (Notifications) alerts every other admin here, as 0024 asks.
      return { link: issued, ended: endedSessions };
    });
    for (const sessionId of ended) this.#notifier.sessionEnded(sessionId);
    return link;
  }

  #enabledAdmin(familyId: string, username: string): Member {
    const typed = username.trim();
    const member = this.#members.findByUsername(familyId, typed.toLowerCase());
    if (member === undefined) throw new NotAnAdmin(`No member has the username "${typed}".`);
    if (!member.isAdmin) throw new NotAnAdmin(`${member.username} isn't an admin.`);
    if (member.disabledAt !== null) {
      throw new NotAnAdmin(`${member.username} is disabled; another admin enables them first.`);
    }
    return member;
  }

  #issueLink(familyId: string, memberId: string): IssuedSetupLink {
    this.#links.removeUnused(familyId, memberId);
    const token = this.#tokens.newToken();
    const expiresAt = new Date(this.#clock.now().getTime() + ADMIN_RESET_LINK_LIFETIME_MS);
    this.#links.add({
      id: randomUUID(),
      familyId,
      tokenHash: this.#tokens.hashOf(token),
      purpose: "admin-reset",
      memberId,
      createdBy: null,
      expiresAt,
      usedAt: null,
    });
    return { url: setupLinkUrl(this.#publicOrigin, token), expiresAt };
  }
}
