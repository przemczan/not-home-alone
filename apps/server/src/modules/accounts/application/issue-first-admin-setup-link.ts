import { randomUUID } from "node:crypto";
import { AdminAlreadyExists } from "../domain/errors.ts";
import { FIRST_ADMIN_LINK_LIFETIME_MS, setupLinkUrl } from "../domain/setup-link.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { SetupLinkRepository } from "../ports/setup-link-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";

export interface IssuedSetupLink {
  readonly url: string;
  readonly expiresAt: Date;
}

/**
 * The installer's one-time link to set up the first admin
 * (docs/accounts-and-access/decisions/0005-first-admin.md), from the server's `setup-link` command.
 * Refused once an admin exists; a new link voids the older unused ones. Its `setup-link.issued`
 * entry is by the server command (0024), never with the link. A locked-out admin's way back is
 * `ResetAdmin`.
 */
export class IssueFirstAdminSetupLink {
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
    this.#members = dependencies.members;
    this.#links = dependencies.links;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#publicOrigin = dependencies.publicOrigin;
    this.#audit = dependencies.audit;
  }

  execute(familyId: string, origin: AuditOrigin): IssuedSetupLink {
    return this.#transactions.run(() => {
      if (this.#members.adminExists(familyId)) throw new AdminAlreadyExists();
      this.#links.removeUnused(familyId, null);
      const token = this.#tokens.newToken();
      const expiresAt = new Date(this.#clock.now().getTime() + FIRST_ADMIN_LINK_LIFETIME_MS);
      this.#links.add({
        id: randomUUID(),
        familyId,
        tokenHash: this.#tokens.hashOf(token),
        purpose: "first-admin",
        memberId: null,
        createdBy: null,
        expiresAt,
        usedAt: null,
      });
      this.#audit.record({
        type: "setup-link.issued",
        details: {
          purpose: "first-admin",
          reason: "first-admin",
          expiresAt: expiresAt.toISOString(),
        },
        actor: { kind: "server-command" },
        targetMemberId: null,
        outcome: "succeeded",
        origin,
      });
      return { url: setupLinkUrl(this.#publicOrigin, token), expiresAt };
    });
  }
}
