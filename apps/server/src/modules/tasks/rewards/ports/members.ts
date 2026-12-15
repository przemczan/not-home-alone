import type { RewardsActor, RewardsPermission } from "../domain/rewards-permissions.ts";

/** A member of the family as rewards sees them: never a removed one. */
export interface Member {
  readonly memberId: string;
  readonly displayName: string;
  readonly role: "parent" | "child";
}

/** The signed-in member whose permission is asked, as the platform knows them. */
export interface Caller extends Omit<RewardsActor, "permission"> {
  readonly isAdmin: boolean;
}

/** The family's members and their permission on rewards, which points and purchases need. */
export interface Members {
  /** The member, or undefined for a removed or unknown one. */
  find(memberId: string): Member | undefined;
  /** Every member who isn't removed, in no particular order. */
  list(): readonly Member[];
  /** The family's Parents who aren't removed, in no particular order: who decides a purchase. */
  parents(): readonly Member[];
  /** The member's permission on rewards now. */
  permissionOf(member: Caller): RewardsPermission;
}
