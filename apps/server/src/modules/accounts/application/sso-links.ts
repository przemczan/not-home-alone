import { LastSignInMethod, SsoLinkNotFound } from "../domain/errors.ts";
import { mayManage, type Member } from "../domain/member.ts";
import { isLastSignInMethod } from "../domain/sign-in-methods.ts";
import type { SsoLink, SsoLinkView } from "../domain/sso.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { SsoIdentity } from "../ports/sso-protocol.ts";
import type { SsoLinkRepository } from "../ports/sso-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, memberToManage, ownMember, type Actor } from "./actor.ts";
import type { SignInMethodCounter } from "./sign-in-method-count.ts";

/** The link of the identity in this family; only (issuer, subject) ever match, never an email. */
export function familyLinkOf(
  links: SsoLinkRepository,
  familyId: string,
  identity: SsoIdentity,
): SsoLink | undefined {
  const link = links.findByIdentity(identity.issuer, identity.subject);
  return link?.familyId === familyId ? link : undefined;
}

/** Whom an identity a provider vouched for signs in as, or why it signs no one in. */
export type SsoSignInMatch =
  | { readonly kind: "member"; readonly link: SsoLink; readonly member: Member }
  | { readonly kind: "unknown-identity" }
  | { readonly kind: "member-disabled"; readonly link: SsoLink; readonly member: Member };

/**
 * The member a sign-in with the identity is for (docs/accounts-and-access/decisions/0002-sso-providers.md):
 * the one linked to its (issuer, subject) in this family, while they aren't disabled. A sign-in
 * never links an identity nor makes a member.
 */
export function signInMatchOf(
  dependencies: { readonly links: SsoLinkRepository; readonly members: MemberRepository },
  familyId: string,
  identity: SsoIdentity,
): SsoSignInMatch {
  const link = familyLinkOf(dependencies.links, familyId, identity);
  const member =
    link === undefined ? undefined : dependencies.members.findById(familyId, link.memberId);
  if (link === undefined || member === undefined) return { kind: "unknown-identity" };
  if (member.disabledAt !== null) return { kind: "member-disabled", link, member };
  return { kind: "member", link, member };
}

/**
 * A managed member's SSO sign-ins, for a Parent who manages a Child or an admin
 * (docs/accounts-and-access/decisions/0012-parent-manages-child.md).
 */
export class ListMemberSsoLinks {
  readonly #members: MemberRepository;
  readonly #links: SsoLinkRepository;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly links: SsoLinkRepository;
  }) {
    this.#members = dependencies.members;
    this.#links = dependencies.links;
  }

  execute(actor: Actor, memberId: string): SsoLinkView[] {
    const member = memberToManage(this.#members, actor, memberId, mayManage);
    return this.#links.listForMember(member.familyId, member.id);
  }
}

/**
 * Unlinks an SSO sign-in, the member's own or, for a Parent or an admin, a managed member's; never
 * their last way of signing in (docs/accounts-and-access/decisions/0001-sign-in-methods.md). It ends
 * no session.
 */
export class UnlinkSso {
  readonly #members: MemberRepository;
  readonly #links: SsoLinkRepository;
  readonly #counter: SignInMethodCounter;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly links: SsoLinkRepository;
    readonly counter: SignInMethodCounter;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#members = dependencies.members;
    this.#links = dependencies.links;
    this.#counter = dependencies.counter;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  /** Throws `SsoLinkNotFound` and `LastSignInMethod`. */
  own(actor: Actor, linkId: string, origin: AuditOrigin): void {
    assertRecentSignIn(actor, this.#clock.now());
    this.#transactions.run(() => {
      this.#unlink(actor, ownMember(this.#members, actor), linkId, false, origin);
    });
  }

  /** Throws `MemberNotFound`, `NotAllowed`, `SsoLinkNotFound` and `LastSignInMethod`. */
  ofMember(actor: Actor, memberId: string, linkId: string, origin: AuditOrigin): void {
    const member = memberToManage(this.#members, actor, memberId, mayManage);
    assertRecentSignIn(actor, this.#clock.now());
    this.#transactions.run(() => {
      this.#unlink(actor, member, linkId, true, origin);
    });
  }

  #unlink(
    actor: Actor,
    member: Member,
    linkId: string,
    byManager: boolean,
    origin: AuditOrigin,
  ): void {
    const link = this.#links.findForMember(member.familyId, member.id, linkId);
    if (link === undefined) throw new SsoLinkNotFound();
    if (isLastSignInMethod(this.#counter.countFor(member), "sso")) throw new LastSignInMethod();
    this.#links.remove(member.familyId, link.id);
    this.#audit.record({
      type: "sso-link.removed",
      details: { linkId: link.id, providerId: link.providerId, byManager },
      actor: { kind: "member", memberId: actor.memberId },
      targetMemberId: member.id,
      outcome: "succeeded",
      origin,
    });
  }
}
