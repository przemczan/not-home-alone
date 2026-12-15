import { z } from "zod";
import { defineLiveEvent, type LiveEventPayload } from "../live-updates/events.ts";
import { purchaseIdSchema, rewardIdSchema } from "./routes.ts";

/** A member's points changed; sent to that member and every Parent. */
export const pointsChangedEvent = defineLiveEvent("rewards.points-changed", {
  memberId: z.uuid().describe("The member whose points changed."),
});

/** A reward was made, changed, switched off or on, or deleted; sent to every member with view. */
export const rewardChangedEvent = defineLiveEvent("rewards.reward-changed", {
  rewardId: rewardIdSchema,
});

/** A reward was bought, or a purchase given or turned down; sent to the buyer and every Parent. */
export const purchaseChangedEvent = defineLiveEvent("rewards.purchase-changed", {
  purchaseId: purchaseIdSchema,
  memberId: z.uuid().describe("The member who bought it."),
});

/** Every live event of rewards; they carry ids only. */
export const rewardsEvents = [
  pointsChangedEvent,
  rewardChangedEvent,
  purchaseChangedEvent,
] as const;

export type RewardsLiveEvent = LiveEventPayload<(typeof rewardsEvents)[number]>;
