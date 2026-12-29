import { and, eq, type SQL } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type {
  ConnectionsChoiceRepository,
  ConnectionsConsent,
} from "../../ports/connections-choice-repository.ts";
import { locationSharing } from "./schema.ts";

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteConnectionsChoiceRepository implements ConnectionsChoiceRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  of(familyId: string, memberId: string): ConnectionsConsent {
    const row = this.#db
      .select({
        mayKnow: locationSharing.connectionsMayKnowWhenHome,
        withoutSharingSince: locationSharing.connectionsWithoutSharingSince,
      })
      .from(locationSharing)
      .where(and(eq(locationSharing.familyId, familyId), eq(locationSharing.memberId, memberId)))
      .get();
    return row ?? { mayKnow: false, withoutSharingSince: null };
  }

  chosenBy(familyId: string): ReadonlySet<string> {
    return new Set(
      this.#membersWhere(familyId, eq(locationSharing.connectionsMayKnowWhenHome, true)),
    );
  }

  save(familyId: string, memberId: string, consent: ConnectionsConsent): void {
    // A member who never opened the module gets the default settings, as with a phone's report.
    const values = {
      connectionsMayKnowWhenHome: consent.mayKnow,
      connectionsWithoutSharingSince: consent.withoutSharingSince,
    };
    this.#db
      .insert(locationSharing)
      .values({ familyId, memberId, ...values })
      .onConflictDoUpdate({
        target: [locationSharing.familyId, locationSharing.memberId],
        set: values,
      })
      .run();
  }

  toAsk(familyId: string): readonly string[] {
    return this.#membersWhere(familyId, eq(locationSharing.connectionsWithoutSharingToAsk, true));
  }

  asked(familyId: string): void {
    this.#db
      .update(locationSharing)
      .set({ connectionsWithoutSharingToAsk: false })
      .where(eq(locationSharing.familyId, familyId))
      .run();
  }

  #membersWhere(familyId: string, which: SQL): readonly string[] {
    return this.#db
      .select({ memberId: locationSharing.memberId })
      .from(locationSharing)
      .where(and(eq(locationSharing.familyId, familyId), which))
      .all()
      .map((row) => row.memberId);
  }
}
