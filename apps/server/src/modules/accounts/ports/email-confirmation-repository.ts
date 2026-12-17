import type { EmailConfirmation } from "../domain/email-confirmation.ts";

/** The confirmation links sent to members' pending emails. */
export interface EmailConfirmationRepository {
  add(confirmation: EmailConfirmation): void;
  /** The family's link of the token, whoever's it is. */
  findByTokenHash(familyId: string, tokenHash: Uint8Array): EmailConfirmation | undefined;
  /** The member's newest link not used yet, expired or not; undefined when there is none. */
  findLatestUnused(familyId: string, memberId: string): EmailConfirmation | undefined;
  /**
   * Marks the link used if it is still unused and unexpired at `now`; false when it isn't, as
   * when another request used it first.
   */
  markUsed(familyId: string, confirmationId: string, now: Date): boolean;
  /** Deletes every link of the member's, used or not, as when a newer one voids them. */
  removeForMember(familyId: string, memberId: string): void;
  /** Deletes the family's links used or expired by `now`; answers how many. */
  removeEnded(familyId: string, now: Date): number;
}
