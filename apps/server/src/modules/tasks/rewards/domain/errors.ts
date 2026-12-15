/** A rewards rule refused the request; the HTTP adapter maps each kind to its problem. */
export abstract class RewardsError extends Error {}

/**
 * The caller may not do this: a Child managing rewards, deciding a purchase, changing points by
 * hand or reading another member's points (docs/rewards/spec.md, Who may do what).
 */
export class RewardsActionNotAllowed extends RewardsError {
  override readonly name = "RewardsActionNotAllowed";
  constructor() {
    super("You may not do this.");
  }
}

/** A points history cursor this module never answered, so a client can't page from a made-up place. */
export class InvalidPointsCursor extends RewardsError {
  override readonly name = "InvalidPointsCursor";
  constructor() {
    super("The cursor is not one this list answered.");
  }
}

/** A change to points by hand the rules refuse: 0, beyond ±1000, or without a reason. */
export class InvalidPointsAdjustment extends RewardsError {
  override readonly name = "InvalidPointsAdjustment";
}

/** No member with the id who isn't removed, so their points can't be changed by hand. */
export class MemberNotFound extends RewardsError {
  override readonly name = "MemberNotFound";
  constructor() {
    super("There is no such member.");
  }
}

/** A reward's name, description or cost the rules refuse (docs/rewards/spec.md, Rewards and purchases). */
export class InvalidReward extends RewardsError {
  override readonly name = "InvalidReward";
}

/** No reward with the id in the caller's family, or a switched-off one a Child can't see. */
export class RewardNotFound extends RewardsError {
  override readonly name = "RewardNotFound";
  constructor() {
    super("There is no such reward.");
  }
}

/** No purchase with the id that the caller may see: a Child sees only their own. */
export class PurchaseNotFound extends RewardsError {
  override readonly name = "PurchaseNotFound";
  constructor() {
    super("There is no such purchase.");
  }
}

/** The reward is switched off, so nobody buys it. */
export class RewardSwitchedOff extends RewardsError {
  override readonly name = "RewardSwitchedOff";
  constructor() {
    super("The reward is switched off.");
  }
}

/** The reward costs more than the buyer's points total, which may already be below 0. */
export class NotEnoughPoints extends RewardsError {
  override readonly name = "NotEnoughPoints";
  constructor() {
    super("You don't have enough points for this reward.");
  }
}

/** The purchase was already given or turned down, most often by another Parent first. */
export class PurchaseAlreadyDecided extends RewardsError {
  override readonly name = "PurchaseAlreadyDecided";
  constructor() {
    super("The purchase was already given or turned down.");
  }
}
