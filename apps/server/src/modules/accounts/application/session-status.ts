import type { Member } from "../domain/member.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { SecondFactorRepository } from "../ports/second-factor-repository.ts";

/** What the app needs to know before it shows anything: who is signed in, or whether to set up. */
export class SessionStatus {
  readonly #members: MemberRepository;
  readonly #factors: SecondFactorRepository;

  constructor(members: MemberRepository, factors: SecondFactorRepository) {
    this.#members = members;
    this.#factors = factors;
  }

  signedInMember(familyId: string, memberId: string): Member | undefined {
    return this.#members.findById(familyId, memberId);
  }

  /** No admin exists yet: the instance waits for its first admin's set-up link. */
  needsSetup(familyId: string): boolean {
    return !this.#members.adminExists(familyId);
  }

  /**
   * The member is marked admin but has no second factor, so acts as a Parent until they add one
   * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md).
   */
  secondFactorEnrolmentRequired(member: Member): boolean {
    return member.isAdmin && !this.#factors.hasAny(member.familyId, member.id);
  }
}
