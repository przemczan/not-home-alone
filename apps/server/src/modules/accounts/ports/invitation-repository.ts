import type { Invitation } from "../domain/invitation.ts";

/** The family's invitations; every call names the family it reads or changes. */
export interface InvitationRepository {
  add(invitation: Invitation): void;
  findByTokenHash(familyId: string, tokenHash: Uint8Array): Invitation | undefined;
  findById(familyId: string, invitationId: string): Invitation | undefined;
  /** The invitations still open at `now`: unused, unrevoked and unexpired; newest first. */
  listOpen(familyId: string, now: Date): Invitation[];
  /** Revokes the invitation if it is still open at `now`; false when it isn't. */
  revoke(familyId: string, invitationId: string, now: Date): boolean;
  /** Revokes every invitation the member made that is still open at `now`; answers how many. */
  revokeOpenCreatedBy(familyId: string, memberId: string, now: Date): number;
  /**
   * Marks the invitation used by the new member if it is still open at `now`; false when it isn't,
   * as when another request used it first.
   */
  markUsed(familyId: string, invitationId: string, memberId: string, now: Date): boolean;
  /**
   * Gives the invitation a new token if it is still open at `now`, so its old link stops working;
   * answers it renewed, or undefined when it isn't open.
   */
  renewToken(
    familyId: string,
    invitationId: string,
    tokenHash: Uint8Array,
    now: Date,
  ): Invitation | undefined;
  /** Records that its email was sent at `now`; answers it, or undefined when it is gone. */
  markEmailed(familyId: string, invitationId: string, now: Date): Invitation | undefined;
}
