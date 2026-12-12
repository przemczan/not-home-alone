import type { Member } from "../domain/member.ts";
import type { MemberRepository } from "../ports/member-repository.ts";

/** The family's members, for any signed-in member, such as to name who added or bought an item. */
export class ListMembers {
  readonly #members: MemberRepository;

  constructor(members: MemberRepository) {
    this.#members = members;
  }

  execute(familyId: string): Member[] {
    return this.#members.list(familyId);
  }
}
