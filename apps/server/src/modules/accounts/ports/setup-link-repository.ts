import type { SetupLink } from "../domain/setup-link.ts";

export interface SetupLinkRepository {
  add(link: SetupLink): void;
  findByTokenHash(familyId: string, tokenHash: Uint8Array): SetupLink | undefined;
  /**
   * Deletes a member's unused links, whatever their purpose, or with a null member the unused
   * `first-admin` links.
   */
  removeUnused(familyId: string, memberId: string | null): void;
  /** Deletes every link of the member's, used or not, as when they are removed. */
  removeAllForMember(familyId: string, memberId: string): void;
  /**
   * Marks the link used if it is still unused and unexpired at `now`; false when it isn't, as
   * when another request used it first.
   */
  markUsed(familyId: string, linkId: string, now: Date): boolean;
}
