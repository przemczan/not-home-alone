import { SetupLinkInvalid } from "../domain/errors.ts";
import type { Member } from "../domain/member.ts";
import { isUsable, type SetupLink } from "../domain/setup-link.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { SetupLinkRepository } from "../ports/setup-link-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";

export type UsableSetupLink =
  | { readonly link: SetupLink & { readonly purpose: "first-admin" } }
  | {
      readonly link: SetupLink & { readonly purpose: "member" | "admin-reset" };
      readonly member: Member;
    };

/**
 * Finds the set-up link a token opens, if it can still be used: unused, unexpired, for the first
 * admin only while no admin exists, and for a member or a reset admin only while they aren't
 * disabled.
 */
export class InspectSetupLink {
  readonly #links: SetupLinkRepository;
  readonly #members: MemberRepository;
  readonly #tokens: TokenGenerator;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly links: SetupLinkRepository;
    readonly members: MemberRepository;
    readonly tokens: TokenGenerator;
    readonly clock: Clock;
  }) {
    this.#links = dependencies.links;
    this.#members = dependencies.members;
    this.#tokens = dependencies.tokens;
    this.#clock = dependencies.clock;
  }

  /** Throws `SetupLinkInvalid` for a link that can't be used, whatever the reason. */
  execute(familyId: string, token: string): UsableSetupLink {
    const link = this.#links.findByTokenHash(familyId, this.#tokens.hashOf(token));
    if (link === undefined || !isUsable(link, this.#clock.now())) throw new SetupLinkInvalid();
    if (link.purpose === "first-admin") {
      if (this.#members.adminExists(familyId)) throw new SetupLinkInvalid();
      return { link: { ...link, purpose: link.purpose } };
    }
    const member =
      link.memberId === null ? undefined : this.#members.findById(familyId, link.memberId);
    if (member === undefined || member.disabledAt !== null) throw new SetupLinkInvalid();
    return { link: { ...link, purpose: link.purpose }, member };
  }
}
