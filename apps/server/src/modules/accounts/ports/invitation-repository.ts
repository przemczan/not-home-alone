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
}
