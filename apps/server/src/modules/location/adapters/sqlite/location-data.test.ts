import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import { migratedDatabase } from "../../../../test-support/test-app.ts";
import { deleteLocationData, deleteRemovedMembersLocation } from "./location-data.ts";
import {
  locationLatest,
  locationOwnLatest,
  locationOwnPlacePresence,
  locationOwnReminderConsents,
  locationPlaceAlerts,
  locationPlacePresence,
  locationPlaces,
  locationPositions,
  locationReminderPhones,
  locationReminders,
  locationSettings,
  locationSharing,
  locationSharingChoices,
  locationSharingPeriods,
  locationTemporaryShares,
} from "./schema.ts";
import { SqliteSharingPeriodRepository } from "./sqlite-sharing-period-repository.ts";
import { SqliteSharingSettingsRepository } from "./sqlite-sharing-settings-repository.ts";
import { SqliteTemporaryShareRepository } from "./sqlite-temporary-share-repository.ts";

const databases: Database[] = [];

afterEach(() => {
  for (const opened of databases.splice(0)) opened.sqlite.close();
});

interface Family {
  readonly database: Database;
  readonly familyId: string;
  readonly mum: string;
  readonly dad: string;
  readonly kid: string;
}

const at = new Date("2026-03-01T12:00:00Z");

/** A family of three, with location rows for each, so one member's removal has others to spare. */
function familyWithLocationData(): Family {
  const database = migratedDatabase();
  databases.push(database);
  const family = {
    database,
    familyId: randomUUID(),
    mum: randomUUID(),
    dad: randomUUID(),
    kid: randomUUID(),
  };
  const { sqlite, db } = database;
  sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(family.familyId, 0);
  const member = sqlite.prepare(
    "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, ?, 'Someone', 'parent', 0, 0, 'red')",
  );
  for (const id of [family.mum, family.dad, family.kid]) member.run(id, family.familyId, id);

  const { familyId } = family;
  const position = (memberId: string) => ({
    id: randomUUID(),
    familyId,
    memberId,
    recordedAt: at,
    receivedAt: at,
    latitude: 52.1,
    longitude: 21.0,
    accuracyM: 10,
    mode: "still" as const,
    moving: false,
    batteryPercent: 80,
  });
  for (const memberId of [family.mum, family.dad, family.kid]) {
    db.insert(locationPositions).values(position(memberId)).run();
    db.insert(locationLatest).values(position(memberId)).run();
    db.insert(locationSharing)
      .values({
        familyId,
        memberId,
        checkInRecipientIds: [family.mum, family.dad, family.kid].filter((id) => id !== memberId),
      })
      .run();
    db.insert(locationSharingChoices)
      .values(
        [family.mum, family.dad, family.kid]
          .filter((id) => id !== memberId)
          .map((viewerId) => ({ familyId, memberId, viewerId })),
      )
      .run();
    db.insert(locationSharingPeriods)
      .values(
        [family.mum, family.dad, family.kid]
          .filter((id) => id !== memberId)
          .map((viewerId) => ({
            id: randomUUID(),
            familyId,
            memberId,
            viewerId,
            startedAt: at,
            endedAt: null,
          })),
      )
      .run();
  }
  db.insert(locationTemporaryShares)
    .values([
      {
        id: "own",
        familyId,
        memberId: family.kid,
        viewerIds: [family.mum],
        startsAt: at,
        endsAt: null,
      },
      {
        id: "both",
        familyId,
        memberId: family.mum,
        viewerIds: [family.dad, family.kid],
        startsAt: at,
        endsAt: null,
      },
      {
        id: "only-kid",
        familyId,
        memberId: family.dad,
        viewerIds: [family.kid],
        startsAt: at,
        endsAt: null,
      },
    ])
    .run();
  db.insert(locationPlaces)
    .values({
      id: "home",
      familyId,
      name: "Home",
      latitude: 52.1,
      longitude: 21.0,
      createdBy: family.kid,
      createdAt: at,
      updatedAt: at,
    })
    .run();
  db.insert(locationPlaceAlerts)
    .values([
      {
        familyId,
        memberId: family.mum,
        placeId: "home",
        subjectMemberId: family.kid,
        onArrive: true,
      },
      {
        familyId,
        memberId: family.kid,
        placeId: "home",
        subjectMemberId: family.dad,
        onLeave: true,
      },
      {
        familyId,
        memberId: family.mum,
        placeId: "home",
        subjectMemberId: family.dad,
        onLeave: true,
      },
    ])
    .run();
  db.insert(locationPlacePresence)
    .values([
      { familyId, memberId: family.kid, placeId: "home", since: at },
      { familyId, memberId: family.mum, placeId: "home", since: at },
    ])
    .run();
  const reminder = (id: string, memberId: string, subjectMemberId: string) => ({
    id,
    familyId,
    memberId,
    subjectMemberId,
    text: "Buy batteries",
    when: "arrive" as const,
    placeId: "home",
    repeat: "once" as const,
    status: "set" as const,
    setAt: at,
  });
  db.insert(locationReminders)
    .values([
      reminder("kids-own", family.kid, family.kid),
      reminder("kids-about-mum", family.kid, family.mum),
      reminder("mums-about-kid", family.mum, family.kid),
      reminder("mums-own", family.mum, family.mum),
    ])
    .run();
  for (const memberId of [family.kid, family.mum]) {
    db.insert(locationOwnLatest)
      .values({
        familyId,
        memberId,
        recordedAt: at,
        latitude: 52.1,
        longitude: 21.0,
        accuracyM: 10,
      })
      .run();
    db.insert(locationOwnPlacePresence).values({ familyId, memberId, placeId: "home" }).run();
    db.insert(locationOwnReminderConsents).values({ familyId, memberId, since: at }).run();
    db.insert(locationReminderPhones)
      .values({
        familyId,
        memberId,
        sessionId: `${memberId}-phone`,
        canSend: true,
        toldToSend: true,
      })
      .run();
  }
  db.insert(locationSettings).values({ familyId, historyDays: 14 }).run();
  return family;
}

function memberIds(rows: readonly { memberId: string }[]): string[] {
  return [...new Set(rows.map((row) => row.memberId))].toSorted();
}

/** What the server keeps for a member's own reminders beside them. */
const ownTrackTables = [
  locationOwnLatest,
  locationOwnPlacePresence,
  locationOwnReminderConsents,
  locationReminderPhones,
];

describe("deleteRemovedMembersLocation", () => {
  it("deletes the member's own rows and keeps the others'", () => {
    const { database, familyId, mum, dad, kid } = familyWithLocationData();
    const { db } = database;

    deleteRemovedMembersLocation(db, familyId, kid);

    expect(memberIds(db.select().from(locationPositions).all())).toEqual([dad, mum].toSorted());
    expect(memberIds(db.select().from(locationLatest).all())).toEqual([dad, mum].toSorted());
    expect(memberIds(db.select().from(locationSharing).all())).toEqual([dad, mum].toSorted());
    const choices = db.select().from(locationSharingChoices).all();
    expect(choices.map((choice) => [choice.memberId, choice.viewerId])).toEqual(
      expect.arrayContaining([
        [mum, dad],
        [dad, mum],
      ]),
    );
    expect(choices).toHaveLength(2);
    const periods = db.select().from(locationSharingPeriods).all();
    expect(periods).toHaveLength(2);
    expect(periods.some((period) => period.viewerId === kid || period.memberId === kid)).toBe(
      false,
    );
    expect(
      db
        .select()
        .from(locationPlacePresence)
        .all()
        .map((row) => row.memberId),
    ).toEqual([mum]);
    expect(
      db
        .select()
        .from(locationPlaceAlerts)
        .all()
        .map((row) => [row.memberId, row.subjectMemberId]),
    ).toEqual([[mum, dad]]);
    expect(db.select().from(locationSettings).all()).toHaveLength(1);
  });

  it("deletes the member's reminders, those about them and their own track", () => {
    const { database, familyId, mum, kid } = familyWithLocationData();
    const { db } = database;

    deleteRemovedMembersLocation(db, familyId, kid);

    expect(
      db
        .select()
        .from(locationReminders)
        .all()
        .map((row) => row.id),
    ).toEqual(["mums-own"]);
    for (const table of ownTrackTables) {
      expect(memberIds(db.select().from(table).all())).toEqual([mum]);
    }
  });

  it("removes the member from the others' lists and drops a temporary share left with no viewer", () => {
    const { database, familyId, mum, dad, kid } = familyWithLocationData();
    const { db } = database;

    deleteRemovedMembersLocation(db, familyId, kid);

    const shares = db.select().from(locationTemporaryShares).all();
    expect(shares.map((share) => [share.id, share.viewerIds])).toEqual([["both", [dad]]]);
    for (const sharing of db.select().from(locationSharing).all()) {
      expect(sharing.checkInRecipientIds).toEqual([sharing.memberId === mum ? dad : mum]);
    }
  });

  it("keeps the places the member created", () => {
    const { database, familyId, kid } = familyWithLocationData();

    deleteRemovedMembersLocation(database.db, familyId, kid);

    expect(
      database.db
        .select()
        .from(locationPlaces)
        .all()
        .map((place) => place.id),
    ).toEqual(["home"]);
  });

  it("leaves another family's rows alone", () => {
    const first = familyWithLocationData();
    const other = randomUUID();
    first.database.sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, 0)").run(other);
    first.database.db.insert(locationSettings).values({ familyId: other }).run();

    deleteRemovedMembersLocation(first.database.db, first.familyId, first.kid);
    deleteLocationData(first.database.db, first.familyId);

    expect(first.database.db.select().from(locationSettings).all()).toEqual([
      {
        familyId: other,
        historyDays: 7,
        hostedMapProvider: null,
        hostedMapApiKey: null,
        googleMapsInPlayApp: false,
      },
    ]);
  });
});

describe("deleteLocationData", () => {
  it("deletes every location table's rows of the family", () => {
    const { database, familyId } = familyWithLocationData();

    deleteLocationData(database.db, familyId);

    const tables = [
      locationPositions,
      locationLatest,
      locationSharing,
      locationSharingChoices,
      locationTemporaryShares,
      locationSharingPeriods,
      locationPlaces,
      locationPlaceAlerts,
      locationPlacePresence,
      locationSettings,
      locationReminders,
      ...ownTrackTables,
    ];
    for (const table of tables) expect(database.db.select().from(table).all()).toEqual([]);
  });
});

describe("the sharing repositories", () => {
  it("applies period changes and lists the current and coming periods", () => {
    const { database, familyId, mum, dad } = familyWithLocationData();
    const periods = new SqliteSharingPeriodRepository(database.db);
    const now = new Date("2026-04-01T00:00:00Z");
    const later = new Date("2026-04-02T00:00:00Z");

    const [lasting] = periods.listCurrentAndComing(familyId, mum, now);
    expect(lasting?.to).toBeNull();
    periods.apply(familyId, mum, {
      ends: periods
        .listCurrentAndComing(familyId, mum, now)
        .map((period) => ({ id: period.id, to: now })),
      deletions: [],
      additions: [{ viewerId: dad, from: later, to: null }],
    });

    const listed = periods.listCurrentAndComing(familyId, mum, now);
    expect(listed.map((period) => [period.viewerId, period.from, period.to])).toEqual([
      [dad, later, null],
    ]);
    periods.apply(familyId, mum, {
      ends: [],
      deletions: listed.map((period) => period.id),
      additions: [],
    });
    expect(periods.listCurrentAndComing(familyId, mum, now)).toEqual([]);
  });

  it("saves sharing settings whole and finds them again", () => {
    const { database, familyId, mum, dad, kid } = familyWithLocationData();
    const repository = new SqliteSharingSettingsRepository(database.db);
    const settings = {
      memberId: mum,
      chosenViewerIds: [kid, dad],
      pausedUntil: at,
      stopped: true,
      onSince: at,
      onForSharesOnly: true,
      decidesOwnLocation: true,
      noticeShownAt: at,
      checkInRecipientIds: [kid],
    };

    repository.save(familyId, settings);

    expect(repository.find(familyId, mum)).toEqual({
      ...settings,
      chosenViewerIds: [dad, kid].toSorted(),
    });
    expect(repository.list(familyId)).toHaveLength(3);
  });

  it("deletes ended temporary shares of the member only", () => {
    const { database, familyId, mum, kid } = familyWithLocationData();
    const shares = new SqliteTemporaryShareRepository(database.db);
    const ended = { id: "ended", memberId: mum, viewerIds: [kid], from: at, until: at };

    shares.add(familyId, ended);
    shares.deleteEnded(familyId, mum, at);

    expect(shares.listOf(familyId, mum).map((share) => share.id)).toEqual(["both"]);
    expect(shares.delete(familyId, "both")).toBe(true);
    expect(shares.delete(familyId, "both")).toBe(false);
  });
});
