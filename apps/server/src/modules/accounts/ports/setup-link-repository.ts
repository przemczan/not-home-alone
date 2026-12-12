import type { SetupLink, SetupLinkPurpose } from "../domain/setup-link.ts";

export interface SetupLinkRepository {
  add(link: SetupLink): void;
  findByTokenHash(familyId: string, tokenHash: Uint8Array): SetupLink | undefined;
  /** Deletes the unused links of a purpose, and of a member for `member` links. */
  removeUnused(familyId: string, purpose: SetupLinkPurpose, memberId: string | null): void;
  /**
   * Marks the link used if it is still unused and unexpired at `now`; false when it isn't, as
   * when another request used it first.
   */
  markUsed(familyId: string, linkId: string, now: Date): boolean;
}
