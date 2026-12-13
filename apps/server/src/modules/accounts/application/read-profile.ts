import type { Member } from "../domain/member.ts";
import { mayManageProfile } from "../domain/profile.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import { memberToManage, type Actor } from "./actor.ts";

/**
 * A whole profile, the email and language too, which only the member and whoever manages them
 * read (docs/accounts-and-access/decisions/0013-profile-and-avatar.md).
 */
export class ReadProfile {
  readonly #members: MemberRepository;

  constructor(members: MemberRepository) {
    this.#members = members;
  }

  execute(actor: Actor, memberId: string): Member {
    return memberToManage(this.#members, actor, memberId, mayManageProfile);
  }
}
