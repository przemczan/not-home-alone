import { InvalidReward } from "./errors.ts";

/**
 * docs/rewards/spec.md. The contracts hold the same numbers for the API's validation; the
 * domain keeps its own, as it imports nothing from the contracts.
 */
export const REWARD_NAME_MAX_LENGTH = 80;
export const REWARD_DESCRIPTION_MAX_LENGTH = 500;
export const REWARD_COST_MAX = 10_000;

/** A reward the family's members buy with points; Parents make and change it. */
export interface Reward {
  readonly id: string;
  readonly familyId: string;
  /** Trimmed, 1–80 characters. */
  readonly name: string;
  /** Trimmed, up to 500 characters; empty for none. */
  readonly description: string;
  /** Points, 1–10,000. */
  readonly cost: number;
  /** One of the fixed set the API accepts; null for none. */
  readonly emoji: string | null;
  /** Whether members may buy it; a switched-off one shows only to Parents. */
  readonly active: boolean;
  readonly createdBy: string;
  readonly createdAt: Date;
}

/** What a new reward is made of. */
export interface RewardDraft {
  readonly name: string;
  readonly description?: string | undefined;
  readonly cost: number;
  /** Empty for none. */
  readonly emoji?: string | undefined;
}

/** What a change to a reward asks for; a field left out stays as it is. */
export interface RewardChange {
  readonly name?: string | undefined;
  readonly description?: string | undefined;
  readonly cost?: number | undefined;
  /** Empty takes it off. */
  readonly emoji?: string | undefined;
  readonly active?: boolean | undefined;
}

/** A new, active reward. Throws `InvalidReward` for a name, description or cost the rules refuse. */
export function newReward(
  draft: RewardDraft,
  made: { readonly id: string; readonly familyId: string; readonly createdBy: string },
  at: Date,
): Reward {
  return {
    id: made.id,
    familyId: made.familyId,
    name: normalizeRewardName(draft.name),
    description: normalizeRewardDescription(draft.description ?? ""),
    cost: checkRewardCost(draft.cost),
    emoji: emojiOrNone(draft.emoji ?? ""),
    active: true,
    createdBy: made.createdBy,
    createdAt: at,
  };
}

/**
 * The reward with the change made: edited, switched off or on. Throws `InvalidReward` as
 * `newReward` does. Purchases already made keep their own name, cost and emoji, so a change never
 * reaches them.
 */
export function changeReward(reward: Reward, change: RewardChange): Reward {
  return {
    ...reward,
    name: change.name === undefined ? reward.name : normalizeRewardName(change.name),
    description:
      change.description === undefined
        ? reward.description
        : normalizeRewardDescription(change.description),
    cost: change.cost === undefined ? reward.cost : checkRewardCost(change.cost),
    emoji: change.emoji === undefined ? reward.emoji : emojiOrNone(change.emoji),
    active: change.active ?? reward.active,
  };
}

/** Whether the change leaves the reward as it was, so nothing is written or sent. */
export function sameReward(before: Reward, after: Reward): boolean {
  return (
    before.name === after.name &&
    before.description === after.description &&
    before.cost === after.cost &&
    before.emoji === after.emoji &&
    before.active === after.active
  );
}

function normalizeRewardName(input: string): string {
  const name = input.trim();
  if (name.length < 1 || name.length > REWARD_NAME_MAX_LENGTH) {
    throw new InvalidReward(`A reward's name has 1–${String(REWARD_NAME_MAX_LENGTH)} characters.`);
  }
  return name;
}

function normalizeRewardDescription(input: string): string {
  const description = input.trim();
  if (description.length > REWARD_DESCRIPTION_MAX_LENGTH) {
    throw new InvalidReward(
      `A reward's description has at most ${String(REWARD_DESCRIPTION_MAX_LENGTH)} characters.`,
    );
  }
  return description;
}

function emojiOrNone(emoji: string): string | null {
  return emoji === "" ? null : emoji;
}

function checkRewardCost(cost: number): number {
  if (!Number.isSafeInteger(cost) || cost < 1 || cost > REWARD_COST_MAX) {
    throw new InvalidReward(`A reward costs 1–${String(REWARD_COST_MAX)} points.`);
  }
  return cost;
}
