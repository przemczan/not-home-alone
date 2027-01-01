import { z } from "zod";
import { defineRoute, noContent } from "../route.ts";
import { taskIdSchema } from "../tasks/routes.ts";
import { isRewardEmoji } from "./reward-emoji.ts";

/** The module's key, which its routes, events and translation namespace carry. */
export const REWARDS_MODULE_KEY = "rewards";

/** docs/tasks/decisions/0011-approval-and-points-as-built.md: a change of points by hand. */
export const POINTS_ADJUSTMENT_MAX = 1000;
export const POINTS_REASON_MAX_LENGTH = 200;
/** docs/rewards/spec.md, Rewards: a reward's texts and cost. */
export const REWARD_NAME_MAX_LENGTH = 80;
export const REWARD_DESCRIPTION_MAX_LENGTH = 500;
export const REWARD_COST_MAX = 10_000;
/** How many entries a page of a member's points history holds. */
export const POINTS_HISTORY_PAGE_SIZE = 30;

const memberIdSchema = z.uuid();

export const rewardIdSchema = z.uuid().describe("The reward's id.");
export const purchaseIdSchema = z.uuid().describe("The purchase's id.");

export const rewardNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(REWARD_NAME_MAX_LENGTH)
  .describe("The reward's name, 1–80 characters once trimmed.");
export const rewardDescriptionSchema = z
  .string()
  .trim()
  .max(REWARD_DESCRIPTION_MAX_LENGTH)
  .describe("What the reward is, up to 500 characters once trimmed; empty for none.");
export const rewardCostSchema = z
  .int()
  .min(1)
  .max(REWARD_COST_MAX)
  .describe("What the reward costs, in points: 1–10,000.");
export const rewardEmojiSchema = z
  .string()
  .refine((emoji) => emoji === "" || isRewardEmoji(emoji), {
    message: "The emoji isn't one a reward can have.",
  })
  .describe("The reward's emoji, one of the app's fixed set; empty for none.");

export const rewardSchema = z
  .strictObject({
    id: rewardIdSchema,
    name: z.string().describe("The reward's name."),
    description: z.string().describe("What the reward is; empty for none."),
    cost: z.int().describe("What the reward costs, in points."),
    emoji: z.string().optional().describe("The reward's emoji; left out for none."),
    active: z
      .boolean()
      .describe("Whether members may buy it; a switched-off reward shows only to Parents."),
    createdBy: memberIdSchema.describe("The Parent who made the reward."),
    createdAt: z.iso.datetime().describe("When the reward was made."),
  })
  .describe("A reward members buy with their points.");
export type Reward = z.infer<typeof rewardSchema>;

export const rewardListSchema = z
  .strictObject({
    rewards: z
      .array(rewardSchema)
      .describe("The active rewards, by name; a Parent's list has the switched-off ones too."),
  })
  .describe("The family's rewards.");
export type RewardList = z.infer<typeof rewardListSchema>;

export const createRewardSchema = z
  .strictObject({
    name: rewardNameSchema,
    description: rewardDescriptionSchema
      .optional()
      .describe("What the reward is; empty by default."),
    cost: rewardCostSchema,
    emoji: rewardEmojiSchema.optional(),
  })
  .describe("The new reward, active.");
export type CreateReward = z.infer<typeof createRewardSchema>;

export const changeRewardSchema = z
  .strictObject({
    name: rewardNameSchema.optional(),
    description: rewardDescriptionSchema.optional(),
    cost: rewardCostSchema
      .optional()
      .describe("The new cost; purchases already made keep what they cost."),
    emoji: rewardEmojiSchema.optional(),
    active: z.boolean().optional().describe("Switches the reward on, true, or off, false."),
  })
  .describe("What changes; a field left out stays as it is.");
export type ChangeReward = z.infer<typeof changeRewardSchema>;

export const purchaseStatuses = ["waiting", "given", "turned-down"] as const;
export const purchaseStatusSchema = z
  .enum(purchaseStatuses)
  .describe(
    "A Child's purchase `waiting` for a Parent; `given`, handed over, as a Parent's purchase is at once; or `turned-down`, its points given back.",
  );
export type PurchaseStatus = z.infer<typeof purchaseStatusSchema>;

export const purchaseSchema = z
  .strictObject({
    id: purchaseIdSchema,
    rewardId: rewardIdSchema
      .optional()
      .describe("The reward bought, while it still exists; left out once it is deleted."),
    rewardName: z.string().describe("The reward's name when it was bought."),
    rewardEmoji: z
      .string()
      .optional()
      .describe("The reward's emoji when it was bought; left out for none."),
    points: z.int().describe("The points it cost when it was bought, taken from the buyer."),
    memberId: memberIdSchema.describe("The member who bought it."),
    status: purchaseStatusSchema,
    boughtAt: z.iso.datetime().describe("When it was bought."),
    decidedBy: memberIdSchema
      .optional()
      .describe("The Parent who gave it or turned it down; left out while it waits."),
    decidedAt: z.iso
      .datetime()
      .optional()
      .describe("When it was given or turned down; left out while it waits."),
  })
  .describe("A reward a member bought.");
export type Purchase = z.infer<typeof purchaseSchema>;

export const purchaseListSchema = z
  .strictObject({
    purchases: z
      .array(purchaseSchema)
      .describe(
        "The caller's own purchases for a Child, every member's for a Parent, newest first; a removed member's waiting purchases are left out of `waiting`.",
      ),
  })
  .describe("Purchases of rewards.");
export type PurchaseList = z.infer<typeof purchaseListSchema>;

export const pointsEntryKinds = [
  "task-approved",
  "approval-undone",
  "by-hand",
  "reward-bought",
  "reward-refunded",
] as const;
export const pointsEntryKindSchema = z
  .enum(pointsEntryKinds)
  .describe(
    "What changed the points: `task-approved`, a task's points added; `approval-undone`, taken back as a done task was undone; `by-hand`, a Parent's change; `reward-bought`, a reward's cost taken; `reward-refunded`, a purchase turned down and its points given back.",
  );
export type PointsEntryKind = z.infer<typeof pointsEntryKindSchema>;

export const pointsReasonSchema = z
  .string()
  .trim()
  .min(1)
  .max(POINTS_REASON_MAX_LENGTH)
  .describe("Why the points change, 1–200 characters once trimmed.");

export const pointsEntrySchema = z
  .strictObject({
    id: z.uuid().describe("The entry's id."),
    memberId: memberIdSchema.describe("The member whose points changed."),
    kind: pointsEntryKindSchema,
    amount: z.int().describe("How many points were added, or taken away when below 0."),
    reason: z.string().optional().describe("A change by hand's reason."),
    taskId: taskIdSchema
      .optional()
      .describe("The task the points were for, while it still exists; left out for none."),
    taskTitle: z
      .string()
      .optional()
      .describe("The task's title when the points changed, kept once the task is deleted."),
    purchaseId: purchaseIdSchema
      .optional()
      .describe("The purchase a `reward-bought` or `reward-refunded` entry is for."),
    rewardName: z
      .string()
      .optional()
      .describe(
        "The reward's name when it was bought, for a `reward-bought` or `reward-refunded` entry.",
      ),
    byMemberId: memberIdSchema.describe(
      "Who made the change: the approving Parent, the Parent who undid it, who changed it by hand, the buyer, or the Parent who turned the purchase down.",
    ),
    createdAt: z.iso.datetime().describe("When the points changed."),
  })
  .describe("A change to a member's points.");
export type PointsEntry = z.infer<typeof pointsEntrySchema>;

export const pointsTotalSchema = z
  .strictObject({
    memberId: memberIdSchema.describe("The member's id."),
    displayName: z.string().describe("The member's display name."),
    points: z.int().describe("The sum of the member's points entries; may be below 0."),
  })
  .describe("A member's points total.");
export type PointsTotal = z.infer<typeof pointsTotalSchema>;

export const pointsTotalsSchema = z
  .strictObject({
    totals: z
      .array(pointsTotalSchema)
      .describe(
        "The caller's own total for a Child; every member's, by display name, for a Parent.",
      ),
  })
  .describe("Points totals.");
export type PointsTotals = z.infer<typeof pointsTotalsSchema>;

export const pointsHistoryPageSchema = z
  .strictObject({
    entries: z.array(pointsEntrySchema).describe("The member's points entries, newest first."),
    nextCursor: z
      .string()
      .nullable()
      .describe("Pass as `cursor` for the next page; null when this is the last."),
  })
  .describe("A page of a member's points history.");
export type PointsHistoryPage = z.infer<typeof pointsHistoryPageSchema>;

export const pointsAdjustmentSchema = z
  .strictObject({
    amount: z
      .int()
      .min(-POINTS_ADJUSTMENT_MAX)
      .max(POINTS_ADJUSTMENT_MAX)
      .refine((amount) => amount !== 0, { message: "The amount can't be 0." })
      .describe("Points to add, or to take away when below 0: −1000 to 1000, not 0."),
    reason: pointsReasonSchema,
  })
  .describe("A change to a member's points by hand.");
export type PointsAdjustment = z.infer<typeof pointsAdjustmentSchema>;

const cursorSchema = z.string().max(200).describe("Where the page starts, from `nextCursor`.");
const memberParams = z.strictObject({ memberId: memberIdSchema.describe("The member's id.") });
const rewardParams = z.strictObject({ rewardId: rewardIdSchema });
const purchaseParams = z.strictObject({ purchaseId: purchaseIdSchema });

/** Points, rewards and their purchases (docs/rewards/spec.md). */
export const rewardsRoutes = {
  listPointsTotals: defineRoute({
    method: "get",
    path: "/api/v1/rewards/points",
    operationId: "listPointsTotals",
    description:
      "Lists points totals: the caller's own for a Child, every member's who isn't removed for a Parent.",
    module: REWARDS_MODULE_KEY,
    access: "view",
    responses: { 200: pointsTotalsSchema },
  }),
  getPointsHistory: defineRoute({
    method: "get",
    path: "/api/v1/rewards/points/:memberId/history",
    operationId: "getPointsHistory",
    description:
      "Lists a member's points entries, newest first, 30 a page. A Child sees only their own; a Parent sees every member's, a removed member's too.",
    module: REWARDS_MODULE_KEY,
    access: "view",
    request: {
      params: memberParams,
      query: z
        .strictObject({ cursor: cursorSchema.optional() })
        .describe("Which page of the history."),
    },
    responses: { 200: pointsHistoryPageSchema },
  }),
  adjustPoints: defineRoute({
    method: "post",
    path: "/api/v1/rewards/points/:memberId/adjustments",
    operationId: "adjustPoints",
    description:
      "Adds points to a member's total, or takes them away, by hand with a reason. Only a Parent may, for a member who isn't removed.",
    module: REWARDS_MODULE_KEY,
    access: "view",
    request: { params: memberParams, body: pointsAdjustmentSchema },
    responses: { 201: pointsEntrySchema.describe("The entry the change made.") },
  }),
  listRewards: defineRoute({
    method: "get",
    path: "/api/v1/rewards",
    operationId: "listRewards",
    description:
      "Lists the family's active rewards, by name; a Parent's list has the switched-off ones too.",
    module: REWARDS_MODULE_KEY,
    access: "view",
    responses: { 200: rewardListSchema },
  }),
  createReward: defineRoute({
    method: "post",
    path: "/api/v1/rewards",
    operationId: "createReward",
    description: "Makes a reward, active. Only a Parent may.",
    module: REWARDS_MODULE_KEY,
    access: "view",
    request: { body: createRewardSchema },
    responses: { 201: rewardSchema.describe("The new reward.") },
  }),
  changeReward: defineRoute({
    method: "patch",
    path: "/api/v1/rewards/:rewardId",
    operationId: "changeReward",
    description:
      "Changes a reward's name, description, cost or emoji, or switches it off or on. Only a Parent may; purchases already made keep the name, cost and emoji they had.",
    module: REWARDS_MODULE_KEY,
    access: "view",
    request: { params: rewardParams, body: changeRewardSchema },
    responses: { 200: rewardSchema.describe("The reward as it is now.") },
  }),
  deleteReward: defineRoute({
    method: "delete",
    path: "/api/v1/rewards/:rewardId",
    operationId: "deleteReward",
    description:
      "Deletes a reward. Only a Parent may. Its purchases stay, with their name, cost and emoji, and one still waiting may still be given or turned down.",
    module: REWARDS_MODULE_KEY,
    access: "view",
    request: { params: rewardParams },
    responses: { 204: noContent("The reward is deleted.") },
  }),
  buyReward: defineRoute({
    method: "post",
    path: "/api/v1/rewards/:rewardId/purchases",
    operationId: "buyReward",
    description:
      "Buys an active reward the caller can afford: its cost is taken from their total at once with a `reward-bought` entry. A Child's purchase waits for a Parent; a Parent's is given at once. A switched-off reward is `reward-switched-off`, and one costing more than the caller's total is `not-enough-points`.",
    module: REWARDS_MODULE_KEY,
    access: "view",
    request: { params: rewardParams },
    responses: { 201: purchaseSchema.describe("The purchase.") },
  }),
  listPurchases: defineRoute({
    method: "get",
    path: "/api/v1/rewards/purchases",
    operationId: "listPurchases",
    description:
      "Lists purchases, newest first: a Child's own, or every member's for a Parent. A removed member's waiting purchases are left out of `waiting`.",
    module: REWARDS_MODULE_KEY,
    access: "view",
    request: {
      query: z
        .strictObject({
          status: purchaseStatusSchema.optional().describe("Only purchases in this status."),
        })
        .describe("Which purchases."),
    },
    responses: { 200: purchaseListSchema },
  }),
  givePurchase: defineRoute({
    method: "put",
    path: "/api/v1/rewards/purchases/:purchaseId/given",
    operationId: "givePurchase",
    description:
      "Marks a waiting purchase given. Only a Parent may; a purchase already given or turned down is `purchase-already-decided`.",
    module: REWARDS_MODULE_KEY,
    access: "view",
    request: { params: purchaseParams },
    responses: { 200: purchaseSchema.describe("The purchase as it is now.") },
  }),
  turnDownPurchase: defineRoute({
    method: "put",
    path: "/api/v1/rewards/purchases/:purchaseId/turned-down",
    operationId: "turnDownPurchase",
    description:
      "Turns a waiting purchase down: a `reward-refunded` entry gives its points back. Only a Parent may; a purchase already given or turned down is `purchase-already-decided`.",
    module: REWARDS_MODULE_KEY,
    access: "view",
    request: { params: purchaseParams },
    responses: { 200: purchaseSchema.describe("The purchase as it is now.") },
  }),
} as const;
