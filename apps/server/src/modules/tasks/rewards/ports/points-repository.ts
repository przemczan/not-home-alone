import type { PointsEntry } from "../domain/points.ts";

/** Where a page of a member's points history starts: after the entry made at `createdAt` with `id`. */
export interface PointsPosition {
  readonly createdAt: Date;
  readonly id: string;
}

/**
 * The family's points entries (docs/tasks/decisions/0011-approval-and-points-as-built.md); every
 * call names the family it reads or changes. Entries are only added: a total is their sum.
 */
export interface PointsRepository {
  add(entry: PointsEntry): void;
  /** The sum of the member's entries; 0 with none, and may be below 0. */
  total(familyId: string, memberId: string): number;
  /** Every member's total who has an entry, by member id; a member with none is left out. */
  totals(familyId: string): ReadonlyMap<string, number>;
  /** Up to `limit` of the member's entries, newest first (then by id), after `after`. */
  history(
    familyId: string,
    memberId: string,
    after: PointsPosition | undefined,
    limit: number,
  ): PointsEntry[];
}
