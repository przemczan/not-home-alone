import { randomUUID } from "node:crypto";
import { AdminAlreadyExists } from "../domain/errors.ts";
import { FIRST_ADMIN_LINK_LIFETIME_MS, setupLinkUrl } from "../domain/setup-link.ts";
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
 * (docs/accounts-and-access/decisions/0005-first-admin.md). Refused once an admin exists; a new
 * link voids the older unused ones. A locked-out only admin's way back is part 4's.
 */
export class IssueFirstAdminSetupLink {
  readonly #members: MemberRepository;
  readonly #links: SetupLinkRepository;
  readonly #tokens: TokenGenerator;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #publicOrigin: string;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly links: SetupLinkRepository;
    readonly tokens: TokenGenerator;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly publicOrigin: string;
  }) {
    this.#members = dependencies.members;
    this.#links = dependencies.links;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#publicOrigin = dependencies.publicOrigin;
  }

  execute(familyId: string): IssuedSetupLink {
    return this.#transactions.run(() => {
      if (this.#members.adminExists(familyId)) throw new AdminAlreadyExists();
      this.#links.removeUnused(familyId, "first-admin", null);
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
      return { url: setupLinkUrl(this.#publicOrigin, token), expiresAt };
    });
  }
}
