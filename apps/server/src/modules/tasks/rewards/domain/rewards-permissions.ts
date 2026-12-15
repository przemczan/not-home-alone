/** A member's permission on rewards (docs/modules/decisions/0010-permissions-and-role-defaults.md). */
export type RewardsPermission = "none" | "view" | "edit";

/** The member who reads or changes points, rewards and purchases, as the rules below need them. */
export interface RewardsActor {
  readonly memberId: string;
  readonly role: "parent" | "child";
  /** Their permission on rewards now: the one set for them, otherwise their role's default. */
  readonly permission: RewardsPermission;
}

// docs/rewards/spec.md, Who may do what. The module route gate already holds each route to view on
// rewards; these add the Parent-only rules, and fail closed on a permission of none all the same.

/** Adding or taking away a member's points by hand is a Parent's, with view (accounts 0018). */
export function mayAdjustPoints(actor: RewardsActor): boolean {
  return hasView(actor) && isParent(actor);
}

/** A member sees their own points total and history; a Parent sees every member's. */
export function mayReadPointsOf(actor: RewardsActor, memberId: string): boolean {
  return hasView(actor) && (memberId === actor.memberId || isParent(actor));
}

/**
 * Making, editing, switching off and on, and deleting rewards is a Parent's, with view
 * (accounts 0018); so is seeing a switched-off reward.
 */
export function mayManageRewards(actor: RewardsActor): boolean {
  return hasView(actor) && isParent(actor);
}

/** Any member with view buys a reward (docs/tasks/decisions/0004-rewards.md). */
export function mayBuyReward(actor: RewardsActor): boolean {
  return hasView(actor);
}

/** Marking a purchase given or turning it down is a Parent's, with view (accounts 0018). */
export function mayDecidePurchase(actor: RewardsActor): boolean {
  return hasView(actor) && isParent(actor);
}

/** A member sees their own purchases; a Parent sees every member's. */
export function mayReadPurchaseOf(actor: RewardsActor, buyerId: string): boolean {
  return hasView(actor) && (buyerId === actor.memberId || isParent(actor));
}

function isParent(actor: RewardsActor): boolean {
  return actor.role === "parent";
}

function hasView(actor: RewardsActor): boolean {
  return actor.permission !== "none";
}
