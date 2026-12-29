import { and, eq } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { memberBars } from "../database/schema.ts";

export interface MemberBarsDependencies {
  readonly db: Db;
  readonly familyId: string;
  readonly clock: Clock;
  /** Tells the member's open devices that their bar changed. */
  readonly publishChanged: (memberId: string) => void;
}

/**
 * The modules each member picked for their bar in the mobile app
 * (docs/mobile-app/decisions/0042-each-member-picks-their-bar.md). Nothing here looks at whether a
 * module is on or open to the member: the app fills in for one that is away.
 */
export class MemberBars {
  readonly #db: Db;
  readonly #familyId: string;
  readonly #clock: Clock;
  readonly #publishChanged: (memberId: string) => void;

  constructor(dependencies: MemberBarsDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
    this.#clock = dependencies.clock;
    this.#publishChanged = dependencies.publishChanged;
  }

  /** The keys of the member's picked modules, in order; null while they never chose. */
  pickedBy(memberId: string): readonly string[] | null {
    const row = this.#db
      .select({ moduleKeys: memberBars.moduleKeys })
      .from(memberBars)
      .where(this.#barOf(this.#familyId, memberId))
      .get();
    return row?.moduleKeys ?? null;
  }

  /** Saves the member's picks, or clears them with null; the picks they have already change nothing. */
  pick(memberId: string, moduleKeys: readonly string[] | null): void {
    if (samePicks(this.pickedBy(memberId), moduleKeys)) return;
    if (moduleKeys === null) {
      this.deleteForMember(this.#db, this.#familyId, memberId);
    } else {
      const changedAt = this.#clock.now();
      this.#db
        .insert(memberBars)
        .values({ familyId: this.#familyId, memberId, moduleKeys, changedAt })
        .onConflictDoUpdate({
          target: [memberBars.familyId, memberBars.memberId],
          set: { moduleKeys, changedAt },
        })
        .run();
    }
    this.#publishChanged(memberId);
  }

  /** Deletes the member's picks and tells no one, as in a removed member's transaction. */
  deleteForMember(tx: Db, familyId: string, memberId: string): void {
    tx.delete(memberBars).where(this.#barOf(familyId, memberId)).run();
  }

  #barOf(familyId: string, memberId: string) {
    return and(eq(memberBars.familyId, familyId), eq(memberBars.memberId, memberId));
  }
}

function samePicks(before: readonly string[] | null, after: readonly string[] | null): boolean {
  if (before === null || after === null) return before === after;
  return before.length === after.length && before.every((key, place) => key === after[place]);
}
