import type { Member, Members } from "../ports/members.ts";
import type { PointsRepository } from "../ports/points-repository.ts";
import type { Actor } from "./actor.ts";

/** A member's points total, with the name the list shows. */
export interface PointsTotal {
  readonly memberId: string;
  readonly displayName: string;
  readonly points: number;
}

/**
 * Points totals (docs/tasks/decisions/0011-approval-and-points-as-built.md): a Child's own alone; a
 * Parent's list holds every member who isn't removed, by display name, 0 for one with no entries.
 */
export class ListPointsTotals {
  readonly #points: PointsRepository;
  readonly #members: Pick<Members, "find" | "list">;

  constructor(points: PointsRepository, members: Pick<Members, "find" | "list">) {
    this.#points = points;
    this.#members = members;
  }

  execute(actor: Actor): PointsTotal[] {
    if (actor.role !== "parent") {
      const own = this.#members.find(actor.memberId);
      const total = this.#points.total(actor.familyId, actor.memberId);
      return [{ memberId: actor.memberId, displayName: own?.displayName ?? "", points: total }];
    }
    const totals = this.#points.totals(actor.familyId);
    return this.#members
      .list()
      .toSorted(byName)
      .map((member) => ({
        memberId: member.memberId,
        displayName: member.displayName,
        points: totals.get(member.memberId) ?? 0,
      }));
  }
}

function byName(a: Member, b: Member): number {
  return (
    a.displayName.localeCompare(b.displayName) ||
    (a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0)
  );
}
