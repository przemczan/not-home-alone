import { mayManage } from "../domain/member.ts";
import type { AuditOrigin } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, memberToManage, type Actor } from "./actor.ts";
import type { IssuedSetupLink } from "./issue-first-admin-setup-link.ts";
import type { MemberSetupLinks } from "./member-setup-links.ts";

/**
 * A Parent (for a Child) or an admin makes a member a new set-up link, to reset their password
 * (docs/accounts-and-access/decisions/0006-members-without-email.md). Their older unused links stop
 * working; their password keeps working until the link is used.
 */
export class IssueMemberSetupLink {
  readonly #members: MemberRepository;
  readonly #setupLinks: MemberSetupLinks;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly setupLinks: MemberSetupLinks;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#setupLinks = dependencies.setupLinks;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
  }

  execute(actor: Actor, memberId: string, origin: AuditOrigin): IssuedSetupLink {
    const member = memberToManage(this.#members, actor, memberId, mayManage);
    assertRecentSignIn(actor, this.#clock.now());
    return this.#transactions.run(() => this.#setupLinks.issue(actor, member, "reset", origin));
  }
}
