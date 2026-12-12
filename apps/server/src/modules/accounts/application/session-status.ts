import type { Member } from "../domain/member.ts";
import type { MemberRepository } from "../ports/member-repository.ts";

/** What the app needs to know before it shows anything: who is signed in, or whether to set up. */
export class SessionStatus {
  readonly #members: MemberRepository;

  constructor(members: MemberRepository) {
    this.#members = members;
  }

  signedInMember(familyId: string, memberId: string): Member | undefined {
    return this.#members.findById(familyId, memberId);
  }

  /** No admin exists yet: the instance waits for its first admin's set-up link. */
  needsSetup(familyId: string): boolean {
    return !this.#members.adminExists(familyId);
  }
}
