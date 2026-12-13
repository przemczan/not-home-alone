import type { SecondFactor, SignInChallenge } from "../domain/sign-in-methods.ts";

/** Members' second factors; every call names the family it reads or changes. */
export interface SecondFactorRepository {
  listForMember(familyId: string, memberId: string): SecondFactor[];
  findById(familyId: string, memberId: string, secondFactorId: string): SecondFactor | undefined;
  /** Whether the member has any second factor, which an admin needs to act as one. */
  hasAny(familyId: string, memberId: string): boolean;
  add(secondFactor: SecondFactor): void;
  remove(familyId: string, secondFactorId: string): void;
  /**
   * Records a TOTP code accepted for `step`, only if the step is later than the last one used:
   * false when another request used that step or a later one first.
   */
  markUsed(familyId: string, secondFactorId: string, step: number, usedAt: Date): boolean;
  /** Removes every second factor of the member; answers how many there were. */
  removeAllForMember(familyId: string, memberId: string): number;
}

/** Members' recovery codes, stored only as their HMACs. */
export interface RecoveryCodeRepository {
  /** Replaces every code of the member with these. */
  replaceForMember(
    familyId: string,
    memberId: string,
    codeHashes: readonly Buffer[],
    createdAt: Date,
  ): void;
  /**
   * Marks the member's unused code with this HMAC used: false when they have none such, as an
   * unknown or used code.
   */
  use(familyId: string, memberId: string, codeHash: Buffer, usedAt: Date): boolean;
  /** How many of the member's codes are still unused. */
  countUnused(familyId: string, memberId: string): number;
  removeAllForMember(familyId: string, memberId: string): number;
}

/** Sign-ins waiting for their second factor. */
export interface SignInChallengeRepository {
  add(challenge: SignInChallenge): void;
  findByTokenHash(familyId: string, tokenHash: Buffer): SignInChallenge | undefined;
  /** Adds one to the challenge's wrong codes; answers how many it has now. */
  recordFailure(familyId: string, challengeId: string): number;
  remove(familyId: string, challengeId: string): void;
  removeAllForMember(familyId: string, memberId: string): void;
  /** Removes every challenge that expired by `now`; answers how many. */
  removeExpired(familyId: string, now: Date): number;
}
