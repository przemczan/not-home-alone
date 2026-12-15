import type { Role } from "@nothomealone/contracts";

/**
 * Who looks at the points and rewards, as the server's rules read them (docs/rewards/spec.md): the
 * member and their role.
 */
export interface RewardsViewer {
  readonly memberId: string;
  readonly role: Role;
}

/** A Parent sees every member's points and adds or takes them away by hand; a Child their own. */
export function mayManagePoints(viewer: Pick<RewardsViewer, "role">): boolean {
  return viewer.role === "parent";
}

/**
 * A Parent makes, changes, switches off and deletes rewards, and gives or turns down the purchases
 * waiting; every member buys them.
 */
export function mayManageRewards(viewer: Pick<RewardsViewer, "role">): boolean {
  return viewer.role === "parent";
}
