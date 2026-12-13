import type { Member } from "../domain/member.ts";
import { adminEnrolmentDue, type AdminEnrolmentDue } from "../domain/sign-in-methods.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type {
  RecoveryCodeRepository,
  SecondFactorRepository,
} from "../ports/second-factor-repository.ts";

/** What the app needs to know before it shows anything: who is signed in, or whether to set up. */
export class SessionStatus {
  readonly #members: MemberRepository;
  readonly #factors: SecondFactorRepository;
  readonly #codes: RecoveryCodeRepository;

  constructor(
    members: MemberRepository,
    factors: SecondFactorRepository,
    codes: RecoveryCodeRepository,
  ) {
    this.#members = members;
    this.#factors = factors;
    this.#codes = codes;
  }

  signedInMember(familyId: string, memberId: string): Member | undefined {
    return this.#members.findById(familyId, memberId);
  }

  /** No admin exists yet: the instance waits for its first admin's set-up link. */
  needsSetup(familyId: string): boolean {
    return !this.#members.adminExists(familyId);
  }

  /**
   * Why the member, marked admin, acts as a Parent for now: no second factor, or no recovery codes
   * yet; null when they act as an admin or aren't one
   * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md).
   */
  adminEnrolmentDue(member: Member): AdminEnrolmentDue | null {
    return adminEnrolmentDueOf(member, this.#factors, this.#codes);
  }
}

/** {@link adminEnrolmentDue} from what the repositories hold of the member. */
export function adminEnrolmentDueOf(
  member: Member,
  factors: SecondFactorRepository,
  codes: RecoveryCodeRepository,
): AdminEnrolmentDue | null {
  if (!member.isAdmin) return null;
  return adminEnrolmentDue(
    member,
    factors.listForMember(member.familyId, member.id),
    codes.hasAny(member.familyId, member.id),
  );
}
