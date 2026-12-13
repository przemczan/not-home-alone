import { randomUUID } from "node:crypto";
import type { Member } from "../domain/member.ts";
import { MEMBER_LINK_LIFETIME_MS, setupLinkUrl } from "../domain/setup-link.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { SetupLinkRepository } from "../ports/setup-link-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { Actor } from "./actor.ts";
import type { IssuedSetupLink } from "./issue-first-admin-setup-link.ts";

/** Why a member gets a set-up link: they were just added, or a Parent or an admin resets it. */
export type SetupLinkReason = "added" | "reset";

/**
 * Issues a member's one-time set-up link, lasting 24 hours (docs/accounts-and-access/decisions/
 * 0004-joining.md), in the caller's transaction: their older unused links stop working, and the
 * `setup-link.issued` entry is recorded, never with the link.
 */
export class MemberSetupLinks {
  readonly #links: SetupLinkRepository;
  readonly #tokens: TokenGenerator;
  readonly #clock: Clock;
  readonly #publicOrigin: string;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly links: SetupLinkRepository;
    readonly tokens: TokenGenerator;
    readonly clock: Clock;
    readonly publicOrigin: string;
    readonly audit: AuditRecorder;
  }) {
    this.#links = dependencies.links;
    this.#tokens = dependencies.tokens;
    this.#clock = dependencies.clock;
    this.#publicOrigin = dependencies.publicOrigin;
    this.#audit = dependencies.audit;
  }

  issue(
    actor: Actor,
    member: Member,
    reason: SetupLinkReason,
    origin: AuditOrigin,
  ): IssuedSetupLink {
    const now = this.#clock.now();
    this.#links.removeUnused(member.familyId, "member", member.id);
    const token = this.#tokens.newToken();
    const expiresAt = new Date(now.getTime() + MEMBER_LINK_LIFETIME_MS);
    this.#links.add({
      id: randomUUID(),
      familyId: member.familyId,
      tokenHash: this.#tokens.hashOf(token),
      purpose: "member",
      memberId: member.id,
      createdBy: actor.memberId,
      expiresAt,
      usedAt: null,
    });
    this.#audit.record({
      type: "setup-link.issued",
      details: { purpose: "member", reason, expiresAt: expiresAt.toISOString() },
      actor: { kind: "member", memberId: actor.memberId },
      targetMemberId: member.id,
      outcome: "succeeded",
      origin,
    });
    return { url: setupLinkUrl(this.#publicOrigin, token), expiresAt };
  }
}
