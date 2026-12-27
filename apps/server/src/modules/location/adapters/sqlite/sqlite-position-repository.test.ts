import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import { Transactions } from "../../../../platform/database/transactions.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../../../test-support/test-app.ts";
import { PurgeHistory } from "../../application/the-map.ts";
import type { Position } from "../../domain/positions.ts";
import { locationSettings, locationSharingPeriods } from "./schema.ts";
import {
  SqliteFamilies,
  SqliteLocationSettingsRepository,
  SqlitePhoneStateRepository,
} from "./sqlite-location-family-repositories.ts";
import { SqlitePositionRepository } from "./sqlite-position-repository.ts";
import { SqliteSharingPeriodRepository } from "./sqlite-sharing-period-repository.ts";

const databases: Database[] = [];

afterEach(() => {
  for (const opened of databases.splice(0)) opened.sqlite.close();
});

const now = new Date("2026-12-19T12:00:00.000Z");
const hoursAgo = (count: number): Date => new Date(now.getTime() - count * 60 * 60 * 1000);

interface Family {
  readonly database: Database;
  readonly familyId: string;
  readonly ola: string;
  readonly mum: string;
}

/** Two families, so every query is seen to keep to its own. */
function twoFamilies(): readonly [Family, Family] {
  const database = migratedDatabase();
  databases.push(database);
  const family = (): Family => {
    const familyId = randomUUID();
    const ola = randomUUID();
    const mum = randomUUID();
    database.sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(familyId, 0);
    const member = database.sqlite.prepare(
      "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, ?, 'Someone', 'parent', 0, 0, 'red')",
    );
    for (const id of [ola, mum]) member.run(id, familyId, id);
    return { database, familyId, ola, mum };
  };
  return [family(), family()];
}

function fix(memberId: string, recordedAt: Date): Position {
  return {
    id: randomUUID(),
    memberId,
    recordedAt,
    receivedAt: now,
    latitude: 52.23,
    longitude: 21.01,
    accuracyM: 12,
    mode: "moving",
    moving: true,
    silentAtRest: null,
    batteryPercent: 80,
  };
}

describe("SqlitePositionRepository", () => {
  it("stores new positions and ignores one whose id is stored", () => {
    const [family] = twoFamilies();
    const positions = new SqlitePositionRepository(family.database.db);
    const first = fix(family.ola, hoursAgo(2));
    positions.addNew(family.familyId, [first]);
    positions.addNew(family.familyId, [{ ...first, latitude: 0 }, fix(family.ola, hoursAgo(1))]);

    const stored = positions.listBetween(family.familyId, family.ola, hoursAgo(3), now);
    expect(stored.map((position) => position.latitude)).toEqual([52.23, 52.23]);
    expect(stored[0]).toEqual(first);
  });

  it("lists from `from` up to before `to`, oldest first, of the member's family only", () => {
    const [family, other] = twoFamilies();
    const positions = new SqlitePositionRepository(family.database.db);
    const inRange = [fix(family.ola, hoursAgo(2)), fix(family.ola, hoursAgo(3))];
    positions.addNew(family.familyId, [...inRange, fix(family.ola, hoursAgo(1))]);
    positions.addNew(other.familyId, [fix(other.ola, hoursAgo(2))]);

    expect(positions.listBetween(family.familyId, family.ola, hoursAgo(3), hoursAgo(1))).toEqual(
      inRange.toReversed(),
    );
  });

  it("keeps one newest position a member, replaced whole", () => {
    const [family] = twoFamilies();
    const positions = new SqlitePositionRepository(family.database.db);
    const older = fix(family.ola, hoursAgo(2));
    const newer = { ...fix(family.ola, hoursAgo(1)), batteryPercent: null };
    positions.saveLatest(family.familyId, older);
    positions.saveLatest(family.familyId, newer);
    positions.saveLatest(family.familyId, fix(family.mum, hoursAgo(5)));

    expect(positions.latestOf(family.familyId, family.ola)).toEqual(newer);
    expect(positions.listLatest(family.familyId)).toHaveLength(2);
  });

  it("deletes all of a member's positions, the newest included, and no one else's", () => {
    const [family] = twoFamilies();
    const positions = new SqlitePositionRepository(family.database.db);
    for (const memberId of [family.ola, family.mum]) {
      const position = fix(memberId, hoursAgo(1));
      positions.addNew(family.familyId, [position]);
      positions.saveLatest(family.familyId, position);
    }

    positions.deleteAllOf(family.familyId, family.ola);

    expect(positions.latestOf(family.familyId, family.ola)).toBeUndefined();
    expect(positions.listBetween(family.familyId, family.ola, hoursAgo(2), now)).toEqual([]);
    expect(positions.listBetween(family.familyId, family.mum, hoursAgo(2), now)).toHaveLength(1);
  });
});

describe("SqlitePhoneStateRepository", () => {
  it("records a phone's state for a member who never opened the module, and replaces it", () => {
    const [family, other] = twoFamilies();
    const phoneStates = new SqlitePhoneStateRepository(family.database.db);
    expect(phoneStates.find(family.familyId, family.ola)).toBeNull();

    phoneStates.save(family.familyId, family.ola, { state: "location-off", at: hoursAgo(1) });
    phoneStates.save(family.familyId, family.ola, { state: "ok", at: now });

    expect(phoneStates.find(family.familyId, family.ola)).toEqual({ state: "ok", at: now });
    expect(phoneStates.list(other.familyId)).toEqual(new Map());
  });
});

describe("SqliteFamilies", () => {
  it("lists the families and finds a member's", () => {
    const [family, other] = twoFamilies();
    const families = new SqliteFamilies(family.database.db);

    expect(families.ids().toSorted()).toEqual([family.familyId, other.familyId].toSorted());
    expect(families.familyOf(other.mum)).toBe(other.familyId);
    expect(families.familyOf(randomUUID())).toBeUndefined();
  });
});

describe("SqliteLocationSettingsRepository", () => {
  it("reads the family's hosted map, the map file while an admin chose none", () => {
    const [family, other] = twoFamilies();
    const settings = new SqliteLocationSettingsRepository(family.database.db);
    family.database.db
      .insert(locationSettings)
      .values({
        familyId: family.familyId,
        hostedMapProvider: "stadia",
        hostedMapApiKey: "family-key",
        googleMapsInPlayApp: true,
      })
      .run();
    family.database.db.insert(locationSettings).values({ familyId: other.familyId }).run();

    expect(settings.hostedMap(family.familyId)).toEqual({
      provider: "stadia",
      apiKey: "family-key",
      googleMapsInPlayApp: true,
    });
    const mapFile = { provider: null, apiKey: null, googleMapsInPlayApp: false };
    expect(settings.hostedMap(other.familyId)).toEqual(mapFile);
    expect(settings.hostedMap(randomUUID())).toEqual(mapFile);
  });
});

describe("the history purge", () => {
  it("deletes each family's positions and ended periods older than its setting, keeping the newest", () => {
    const [family, other] = twoFamilies();
    const { db, sqlite } = family.database;
    db.insert(locationSettings).values({ familyId: other.familyId, historyDays: 1 }).run();
    const positions = new SqlitePositionRepository(db);
    const eightDaysAgo = hoursAgo(8 * 24);
    const twoDaysAgo = hoursAgo(2 * 24);
    for (const { familyId, ola } of [family, other]) {
      positions.addNew(familyId, [fix(ola, eightDaysAgo), fix(ola, twoDaysAgo)]);
      positions.saveLatest(familyId, fix(ola, eightDaysAgo));
    }
    const period = (
      familyId: string,
      memberId: string,
      viewerId: string,
      endedAt: Date | null,
    ) => ({
      id: randomUUID(),
      familyId,
      memberId,
      viewerId,
      startedAt: hoursAgo(30 * 24),
      endedAt,
    });
    db.insert(locationSharingPeriods)
      .values([
        period(family.familyId, family.ola, family.mum, eightDaysAgo),
        period(family.familyId, family.mum, family.ola, null),
        period(family.familyId, family.ola, family.mum, twoDaysAgo),
      ])
      .run();
    const clock = new FakeClock(now);

    new PurgeHistory({
      families: new SqliteFamilies(db),
      positions,
      periods: new SqliteSharingPeriodRepository(db),
      settings: new SqliteLocationSettingsRepository(db),
      transactions: new Transactions(sqlite),
      clock,
    }).run();

    const kept = (of: Family) =>
      positions.listBetween(of.familyId, of.ola, hoursAgo(30 * 24), now).map((p) => p.recordedAt);
    expect(kept(family)).toEqual([twoDaysAgo]);
    expect(kept(other)).toEqual([]);
    expect(positions.latestOf(family.familyId, family.ola)?.recordedAt).toEqual(eightDaysAgo);
    expect(
      db
        .select({ endedAt: locationSharingPeriods.endedAt })
        .from(locationSharingPeriods)
        .all()
        .map((row) => row.endedAt)
        .toSorted((a, b) => (a?.getTime() ?? Infinity) - (b?.getTime() ?? Infinity)),
    ).toEqual([twoDaysAgo, null]);
  });
});
