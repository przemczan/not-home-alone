import { randomUUID } from "node:crypto";
import { MemberNotFound } from "../domain/errors.ts";
import { byHandEntry, type PointsEntry } from "../domain/points.ts";
import { mayAdjustPoints } from "../domain/rewards-permissions.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed } from "./allowed.ts";
import type { RewardsWriting } from "./writing.ts";

/** What a change by hand asks for. */
export interface PointsAdjustmentRequest {
  /** Points to add, or to take away when below 0: −1000 to 1000, not 0. */
  readonly amount: number;
  readonly reason: string;
}

/**
 * A Parent adds points to a member's total, or takes them away, by hand with a reason: a `by-hand`
 * entry (docs/tasks/decisions/0011-approval-and-points-as-built.md). A total may go below 0.
 */
export class AdjustPoints {
  readonly #writing: RewardsWriting;

  constructor(writing: RewardsWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `RewardsActionNotAllowed` for a Child, `MemberNotFound` for a removed or unknown member,
   * and `InvalidPointsAdjustment` for an amount or reason the rules refuse.
   */
  execute(actor: Actor, memberId: string, request: PointsAdjustmentRequest): PointsEntry {
    const { points, transactions, changes, members, clock } = this.#writing;
    requireAllowed(mayAdjustPoints(actor));
    if (members.find(memberId) === undefined) throw new MemberNotFound();
    const entry = byHandEntry(
      {
        id: randomUUID(),
        familyId: actor.familyId,
        memberId,
        amount: request.amount,
        reason: request.reason,
        byMemberId: actor.memberId,
      },
      clock.now(),
    );
    transactions.run(() => {
      points.add(entry);
    });
    changes.pointsChanged(memberId);
    return entry;
  }
}
