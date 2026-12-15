import { decodeCursor, encodeCursor } from "../../application/page-cursor.ts";
import { InvalidPointsCursor } from "../domain/errors.ts";
import type { PointsEntry } from "../domain/points.ts";
import { mayReadPointsOf } from "../domain/rewards-permissions.ts";
import type { PointsRepository } from "../ports/points-repository.ts";
import type { Actor } from "./actor.ts";
import { requireAllowed } from "./allowed.ts";

/** How many entries a page of a member's points history holds; the contracts' `POINTS_HISTORY_PAGE_SIZE`. */
export const POINTS_HISTORY_PAGE_SIZE = 30;

export interface PointsHistoryPage {
  readonly entries: readonly PointsEntry[];
  /** Where the next page starts; null on the last. */
  readonly nextCursor: string | null;
}

/**
 * A page of a member's points history, newest first: a member reads their own, a Parent anyone's,
 * a removed member's too, so their history stays to look back on
 * (docs/tasks/decisions/0011-approval-and-points-as-built.md).
 */
export class GetPointsHistory {
  readonly #points: PointsRepository;

  constructor(points: PointsRepository) {
    this.#points = points;
  }

  /**
   * Throws `RewardsActionNotAllowed` for a Child asking another member's, and `InvalidPointsCursor` for
   * a cursor this history never answered.
   */
  execute(actor: Actor, memberId: string, cursor?: string): PointsHistoryPage {
    requireAllowed(mayReadPointsOf(actor, memberId));
    const position =
      cursor === undefined ? undefined : decodeCursor(cursor, () => new InvalidPointsCursor());
    const rows = this.#points.history(
      actor.familyId,
      memberId,
      position === undefined ? undefined : { createdAt: position.at, id: position.id },
      POINTS_HISTORY_PAGE_SIZE + 1,
    );
    const page = rows.slice(0, POINTS_HISTORY_PAGE_SIZE);
    const last = page.at(-1);
    return {
      entries: page,
      nextCursor:
        rows.length > POINTS_HISTORY_PAGE_SIZE && last !== undefined
          ? encodeCursor({ at: last.createdAt, id: last.id })
          : null,
    };
  }
}
