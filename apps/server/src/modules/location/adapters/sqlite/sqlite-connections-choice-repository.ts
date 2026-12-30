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
        mayKnowSince: locationSharing.connectionsMayKnowSince,
        withoutSharingSince: locationSharing.connectionsWithoutSharingSince,
      })
      .from(locationSharing)
      .where(isMember(familyId, memberId))
      .get();
    return row ?? { mayKnow: false, mayKnowSince: null, withoutSharingSince: null };
  }

  chosenBy(familyId: string): ReadonlySet<string> {
    const rows = this.#db
      .select({ memberId: locationSharing.memberId })
      .from(locationSharing)
      .where(
        and(
          eq(locationSharing.familyId, familyId),
          eq(locationSharing.connectionsMayKnowWhenHome, true),
        ),
      )
      .all();
    return new Set(rows.map((row) => row.memberId));
  }

  save(familyId: string, memberId: string, consent: ConnectionsConsent): void {
    const values = {
      connectionsMayKnowWhenHome: consent.mayKnow,
      connectionsMayKnowSince: consent.mayKnowSince,
      connectionsWithoutSharingSince: consent.withoutSharingSince,
      connectionsWithoutSharingToAsk: consent.mayKnow && consent.withoutSharingSince === null,
    };
    this.#db
      .insert(locationSharing)
      // A member who never opened the module stays Off, as new members are.
      .values({ familyId, memberId, stopped: true, ...values })
      .onConflictDoUpdate({
        target: [locationSharing.familyId, locationSharing.memberId],
        set: values,
      })
      .run();
  }

  isToAsk(familyId: string, memberId: string): boolean {
    const row = this.#db
      .select({ isToAsk: locationSharing.connectionsWithoutSharingToAsk })
      .from(locationSharing)
      .where(isMember(familyId, memberId))
      .get();
    return row?.isToAsk ?? false;
  }

  asked(familyId: string, memberId: string): void {
    this.#db
      .update(locationSharing)
      .set({ connectionsWithoutSharingToAsk: false })
      .where(isMember(familyId, memberId))
      .run();
  }
}

function isMember(familyId: string, memberId: string): SQL | undefined {
  return and(eq(locationSharing.familyId, familyId), eq(locationSharing.memberId, memberId));
}
