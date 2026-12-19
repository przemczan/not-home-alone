import type { Member } from "../domain/member.ts";
import { adminEnrolmentDue, type AdminEnrolmentDue } from "../domain/sign-in-methods.ts";
import type {
  RecoveryCodeRepository,
  SecondFactorRepository,
} from "../ports/second-factor-repository.ts";

/**
 * Whether an admin needs a second factor and recovery codes before acting as one
 * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md), and what a member marked
 * admin still owes. In demo mode no admin needs them
 * (docs/accounts-and-access/decisions/0028-demo-mode.md).
 */
export class AdminEnrolments {
  readonly #factors: SecondFactorRepository;
  readonly #codes: RecoveryCodeRepository;
  /** False in demo mode. */
  readonly required: boolean;

  constructor(dependencies: {
    readonly factors: SecondFactorRepository;
    readonly codes: RecoveryCodeRepository;
    readonly required: boolean;
  }) {
    this.#factors = dependencies.factors;
    this.#codes = dependencies.codes;
    this.required = dependencies.required;
  }

  /**
   * Why the member, marked admin, acts as a Parent for now: no second factor, or no recovery codes
   * yet; null when they act as an admin, aren't one, or no admin needs them.
   */
  dueFor(member: Member): AdminEnrolmentDue | null {
    if (!member.isAdmin || !this.required) return null;
    return adminEnrolmentDue(
      member,
      this.#factors.listForMember(member.familyId, member.id),
      this.#codes.hasAny(member.familyId, member.id),
    );
  }
}
