import { and, eq, sql } from "drizzle-orm";
import { phoneStates, type PhoneState } from "@nothomealone/contracts";
import type { Db } from "../../../../platform/database/open.ts";
import { families } from "../../../../platform/database/schema.ts";
import type { HostedMap } from "../../domain/hosted-maps.ts";
import type { PhoneStateReport } from "../../domain/positions.ts";
import type { HomeOrAwayChoiceRepository } from "../../ports/home-or-away-choice-repository.ts";
import type {
  Families,
  LocationSettingsChange,
  LocationSettingsRepository,
  PhoneStateRepository,
} from "../../ports/position-repository.ts";
import { locationSettings, locationSharing } from "./schema.ts";

/** The history an admin's family keeps until they set another (docs/location/data.md#history). */
export const DEFAULT_HISTORY_DAYS = 7;

/** The map file, until an admin switches to a hosted map (docs/location/maps.md#a-hosted-map). */
export const NO_HOSTED_MAP: HostedMap = {
  provider: null,
  apiKey: null,
  googleMapsInPlayApp: false,
};

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqlitePhoneStateRepository implements PhoneStateRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  find(familyId: string, memberId: string): PhoneStateReport | null {
    return this.list(familyId).get(memberId) ?? null;
  }

  list(familyId: string): ReadonlyMap<string, PhoneStateReport> {
    const reports = new Map<string, PhoneStateReport>();
    const rows = this.#db
      .select({
        memberId: locationSharing.memberId,
        state: locationSharing.phoneState,
        at: locationSharing.phoneStateAt,
      })
      .from(locationSharing)
      .where(eq(locationSharing.familyId, familyId))
      .all();
    for (const row of rows) {
      if (row.state === null || row.at === null || !isPhoneState(row.state)) continue;
      reports.set(row.memberId, { state: row.state, at: row.at });
    }
    return reports;
  }

  save(familyId: string, memberId: string, report: PhoneStateReport): void {
    // A member whose phone reports before they ever opened the module gets the default settings.
    const values = { phoneState: report.state, phoneStateAt: report.at };
    this.#db
      .insert(locationSharing)
      .values({ familyId, memberId, ...values })
      .onConflictDoUpdate({
        target: [locationSharing.familyId, locationSharing.memberId],
        set: values,
      })
      .run();
  }
}

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteHomeOrAwayChoiceRepository implements HomeOrAwayChoiceRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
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

  save(familyId: string, memberId: string, connectionsMayKnow: boolean): void {
    // A member who never opened the module gets the default settings, as with a phone's report.
    const values = { connectionsMayKnowWhenHome: connectionsMayKnow };
    this.#db
      .insert(locationSharing)
      .values({ familyId, memberId, ...values })
      .onConflictDoUpdate({
        target: [locationSharing.familyId, locationSharing.memberId],
        set: values,
      })
      .run();
  }
}

function isPhoneState(value: string): value is PhoneState {
  return (phoneStates as readonly string[]).includes(value);
}

export class SqliteLocationSettingsRepository implements LocationSettingsRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  historyDays(familyId: string): number {
    const row = this.#db
      .select({ historyDays: locationSettings.historyDays })
      .from(locationSettings)
      .where(eq(locationSettings.familyId, familyId))
      .get();
    return row?.historyDays ?? DEFAULT_HISTORY_DAYS;
  }

  hostedMap(familyId: string): HostedMap {
    const row = this.#db
      .select({
        provider: locationSettings.hostedMapProvider,
        apiKey: locationSettings.hostedMapApiKey,
        googleMapsInPlayApp: locationSettings.googleMapsInPlayApp,
      })
      .from(locationSettings)
      .where(eq(locationSettings.familyId, familyId))
      .get();
    return row ?? NO_HOSTED_MAP;
  }

  change(familyId: string, change: LocationSettingsChange): void {
    const values = {
      historyDays: change.historyDays,
      hostedMapProvider: change.hostedMap.provider,
      hostedMapApiKey: change.hostedMap.apiKey,
      googleMapsInPlayApp: change.hostedMap.googleMapsInPlayApp,
    };
    this.#db
      .insert(locationSettings)
      .values({ familyId, ...values })
      .onConflictDoUpdate({ target: locationSettings.familyId, set: values })
      .run();
  }
}

/**
 * The platform's `families` and accounts' `members` tables, read by name: accounts owns the latter,
 * and this module reaches accounts only through its index.ts.
 */
export class SqliteFamilies implements Families {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  ids(): readonly string[] {
    return this.#db
      .select({ id: families.id })
      .from(families)
      .all()
      .map((row) => row.id);
  }

  familyOf(memberId: string): string | undefined {
    return this.#db
      .select({ id: families.id })
      .from(families)
      .where(sql`${families.id} = (SELECT family_id FROM members WHERE id = ${memberId})`)
      .get()?.id;
  }
}
