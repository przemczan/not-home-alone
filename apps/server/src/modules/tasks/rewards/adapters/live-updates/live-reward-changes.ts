import {
  pointsChangedEvent,
  purchaseChangedEvent,
  rewardChangedEvent,
  type RewardsLiveEvent,
} from "@nothomealone/contracts";
import type {
  LiveEvents,
  PublishOptions,
} from "../../../../../platform/live-updates/live-events.ts";
import type { Members } from "../../ports/members.ts";
import type { RewardChanges } from "../../ports/reward-changes.ts";

/**
 * Sends the module's changes to open screens as its live events: a member's points and purchases
 * to them and every Parent, who alone see them, and the rewards to every member with view
 * (docs/rewards/spec.md, Live updates). Tasks publishes `points-changed` itself when approving or
 * undoing a task changes points.
 */
export class LiveRewardChanges implements RewardChanges {
  readonly #events: LiveEvents<RewardsLiveEvent>;
  readonly #members: Pick<Members, "parents">;

  constructor(events: LiveEvents<RewardsLiveEvent>, members: Pick<Members, "parents">) {
    this.#events = events;
    this.#members = members;
  }

  pointsChanged(memberId: string): void {
    this.#events.publish(
      { type: pointsChangedEvent.type, memberId },
      this.#memberAndParents(memberId),
    );
  }

  rewardChanged(rewardId: string): void {
    this.#events.publish(
      { type: rewardChangedEvent.type, rewardId },
      { audience: { kind: "module" } },
    );
  }

  purchaseChanged(purchaseId: string, memberId: string): void {
    this.#events.publish(
      { type: purchaseChangedEvent.type, purchaseId, memberId },
      this.#memberAndParents(memberId),
    );
  }

  /** The member and every Parent, each once. */
  #memberAndParents(memberId: string): PublishOptions {
    const parentIds = this.#members.parents().map((parent) => parent.memberId);
    return { audience: { kind: "members", memberIds: [...new Set([memberId, ...parentIds])] } };
  }
}
