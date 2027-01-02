import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import {
  positionChangedEvent,
  problemTypes,
  type HistoryPosition,
  type LocationMember,
  type PhoneState,
  type UploadedPosition,
  type UploadPositionsResult,
} from "@nothomealone/contracts";
import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SignedInTestMember } from "../../../../../test/support/members.ts";
import { auditLog } from "../../../../platform/database/schema.ts";
import { installMapFile } from "../maps/map-file.fixtures.ts";
import { MapFileStore } from "../maps/map-file-store.ts";
import { tileUnder, vectorTile } from "../maps/vector-tile.fixtures.ts";
import { buildArchive } from "../pmtiles/pmtiles.fixtures.ts";
import { locationPlaces } from "../sqlite/schema.ts";
import {
  answered,
  call,
  closeLocationFamilies,
  expectProblem,
  expectStatus,
  locationFamily,
  locationNotificationsOf,
  type Call,
  type LocationFamily,
  type Sender,
} from "./location-routes.fixtures.ts";

afterEach(async () => {
  await closeLocationFamilies();
  vi.useRealTimers();
});

/** The fake clock's now, a day after the family was made, so every sharing period began before. */
const NOW = new Date("2027-03-10T10:00:00.000Z");
const MINUTE_MS = 60 * 1000;

interface PositionsFamily extends LocationFamily {
  readonly parent: SignedInTestMember;
  readonly otherParent: SignedInTestMember;
  readonly child: SignedInTestMember;
  /** The Child's app, signed in with a token. */
  readonly childApp: Sender;
}

/** Two Parents and a Child without control, who shares with both from a day before {@link NOW}. */
async function positionsFamily(): Promise<PositionsFamily> {
  const family = await locationFamily();
  family.clock.set(new Date(NOW.getTime() - 24 * 60 * MINUTE_MS));
  const parent = await family.makeSignedInMember({
    role: "parent",
    isAdmin: true,
    displayName: "Dad",
  });
  const otherParent = await family.makeSignedInMember({ role: "parent", displayName: "Mum" });
  const child = await family.makeSignedInMember({ role: "child", displayName: "Ola" });
  family.clock.set(NOW);
  const childApp = { bearer: await family.signInApp(child) };
  family.published.length = 0;
  return { ...family, parent, otherParent, child, childApp };
}

/** A minute-old fix in central Warsaw; `minutesAgo` moves it back from the clock's now. */
function fix(
  family: LocationFamily,
  minutesAgo = 1,
  overrides: Partial<UploadedPosition> = {},
): UploadedPosition {
  return {
    id: randomUUID(),
    recordedAt: new Date(family.clock.now().getTime() - minutesAgo * MINUTE_MS).toISOString(),
    latitude: 52.2297,
    longitude: 21.0122,
    accuracyM: 12,
    mode: "still",
    batteryPercent: 80,
    ...overrides,
  };
}

const calls = {
  upload: (positions: readonly UploadedPosition[]): Call => ({
    method: "POST",
    url: "/api/v1/location/positions",
    payload: { positions },
  }),
  phoneState: (state: PhoneState): Call => ({
    method: "PUT",
    url: "/api/v1/location/phone-state",
    payload: { state },
  }),
  members: (): Call => ({ method: "GET", url: "/api/v1/location/members" }),
  history: (memberId: string, from: Date, to: Date): Call => ({
    method: "GET",
    url: `/api/v1/location/members/${memberId}/history?from=${from.toISOString()}&to=${to.toISOString()}`,
  }),
  watch: (memberIds: readonly string[]): Call => ({
    method: "PUT",
    url: "/api/v1/location/watching",
    payload: { memberIds },
  }),
  deleteHistory: (memberId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/location/members/${memberId}/history`,
  }),
  changeSharing: (shareWith: readonly string[], pausedUntil: string | null = null): Call => ({
    method: "PUT",
    url: "/api/v1/location/sharing",
    payload: { shareWith, pausedUntil, stopped: false, checkInRecipients: [] },
  }),
  setControl: (childId: string, decidesOwnLocation: boolean): Call => ({
    method: "PUT",
    url: `/api/v1/location/members/${childId}/control`,
    payload: { decidesOwnLocation },
  }),
};

async function upload(
  family: LocationFamily,
  sender: Sender,
  positions: readonly UploadedPosition[],
): Promise<UploadPositionsResult> {
  return answered<UploadPositionsResult>(call(family, sender, calls.upload(positions)));
}

async function memberOnMap(
  family: LocationFamily,
  viewer: SignedInTestMember,
  member: SignedInTestMember,
): Promise<LocationMember | undefined> {
  const { members } = await answered<{ members: LocationMember[] }>(
    call(family, viewer, calls.members()),
  );
  return members.find((each) => each.memberId === member.member.id);
}

/** The member's path the viewer is given, over the last day. */
async function historyOf(
  family: LocationFamily,
  viewer: SignedInTestMember,
  member: SignedInTestMember,
): Promise<string[]> {
  const now = family.clock.now();
  const { positions } = await answered<{ positions: HistoryPosition[] }>(
    call(
      family,
      viewer,
      calls.history(member.member.id, new Date(now.getTime() - 24 * 60 * MINUTE_MS), now),
    ),
  );
  return positions.map((position) => position.recordedAt);
}

function positionChangedAudiences(family: LocationFamily, member: SignedInTestMember): string[][] {
  return family.published
    .filter(
      ({ event }) =>
        event.type === positionChangedEvent.type && event["memberId"] === member.member.id,
    )
    .map(({ options }) =>
      options.audience.kind === "members" ? [...options.audience.memberIds].toSorted() : [],
    );
}

function idsOf(...members: SignedInTestMember[]): string[] {
  return members.map((member) => member.member.id).toSorted();
}

describe("POST /api/v1/location/positions", () => {
  it("is for the mobile app only", async () => {
    const family = await positionsFamily();

    expectProblem(
      await call(family, family.child, calls.upload([fix(family)])),
      403,
      problemTypes.mobileAppOnly,
    );
  });

  it("stores the batch, names each position refused on its own, and tells only the viewers", async () => {
    const family = await positionsFamily();
    const { parent, otherParent, child, childApp } = family;
    const older = fix(family, 10);
    const newest = fix(family, 1, { latitude: 52.25 });
    const refused = [
      fix(family, 2, { latitude: 91 }),
      fix(family, 2, { longitude: -181 }),
      fix(family, 8 * 24 * 60),
      fix(family, -10),
    ];

    const result = await upload(family, childApp, [older, ...refused, newest]);

    expect(result).toEqual({
      refused: [
        { id: refused[0]?.id, reason: "latitude-out-of-range" },
        { id: refused[1]?.id, reason: "longitude-out-of-range" },
        { id: refused[2]?.id, reason: "too-old" },
        { id: refused[3]?.id, reason: "from-the-future" },
      ],
      watched: false,
      sharing: "on",
      location: "on",
      sendForOwnReminders: false,
      sendFor: [],
    });
    expect(positionChangedAudiences(family, child)).toEqual([idsOf(parent, otherParent)]);
    expect((await memberOnMap(family, parent, child))?.latest).toEqual({
      latitude: 52.25,
      longitude: newest.longitude,
      accuracyM: newest.accuracyM,
      recordedAt: newest.recordedAt,
      batteryPercent: newest.batteryPercent,
      placeName: null,
    });
    expect(await historyOf(family, parent, child)).toEqual([older.recordedAt, newest.recordedAt]);
  });

  it("says whether the phone was moving, and nothing for one that didn't say", async () => {
    const family = await positionsFamily();
    const { parent, child, childApp } = family;
    await upload(family, childApp, [fix(family, 2, { mode: "live", moving: true })]);
    expect((await memberOnMap(family, parent, child))?.latest?.moving).toBe(true);

    await upload(family, childApp, [fix(family, 1, { mode: "moving" })]);
    expect((await memberOnMap(family, parent, child))?.latest).not.toHaveProperty("moving");
  });

  it("trusts a phone silent at rest past 2 hours, until a position that doesn't say so", async () => {
    const family = await positionsFamily();
    const { parent, child, childApp } = family;
    await upload(family, childApp, [fix(family, 0, { mode: "still", silentAtRest: true })]);
    family.clock.advance({ minutes: 121 });
    expect(await memberOnMap(family, parent, child)).toMatchObject({
      state: "sharing",
      latest: { silentAtRest: true },
    });

    await upload(family, childApp, [fix(family, 0)]);
    family.clock.advance({ minutes: 121 });
    expect((await memberOnMap(family, parent, child))?.state).toBe("location-off");
  });

  it("ignores a position sent again, and keeps the newest when an older one comes late", async () => {
    const family = await positionsFamily();
    const { parent, child, childApp } = family;
    const newest = fix(family, 1);
    await upload(family, childApp, [newest]);
    family.published.length = 0;

    const late = fix(family, 30);
    expect(await upload(family, childApp, [newest, late])).toEqual({
      refused: [],
      watched: false,
      sharing: "on",
      location: "on",
      sendForOwnReminders: false,
      sendFor: [],
    });

    expect(positionChangedAudiences(family, child)).toEqual([]);
    expect((await memberOnMap(family, parent, child))?.latest?.recordedAt).toBe(newest.recordedAt);
    expect(await historyOf(family, parent, child)).toEqual([late.recordedAt, newest.recordedAt]);
  });

  it("refuses every position while the member doesn't share, saying whether they paused", async () => {
    const family = await positionsFamily();
    const { parent, otherParent } = family;
    const parentApp = { bearer: await family.signInApp(parent) };
    const positions = [fix(family, 2), fix(family, 1)];
    const allRefused = positions.map(({ id }) => ({ id, reason: "not-sharing" }));

    expect(await upload(family, parentApp, positions)).toEqual({
      refused: allRefused,
      watched: false,
      sharing: "off",
      location: "off",
      sendForOwnReminders: false,
      sendFor: [],
    });

    const anHourOn = new Date(NOW.getTime() + 60 * MINUTE_MS).toISOString();
    await answered(call(family, parent, calls.changeSharing([otherParent.member.id], anHourOn)));
    expect(await upload(family, parentApp, positions)).toEqual({
      refused: allRefused,
      watched: false,
      sharing: "paused",
      location: "paused",
      sendForOwnReminders: false,
      sendFor: [],
    });

    expect(positionChangedAudiences(family, parent)).toEqual([]);
    expect(await memberOnMap(family, otherParent, parent)).toEqual({
      memberId: parent.member.id,
      isYou: false,
      state: "paused",
      pausedUntil: anHourOn,
    });
  });
});

describe("GET /api/v1/location/members", () => {
  it("names the family place the newest position lies in", async () => {
    const family = await positionsFamily();
    const { parent, child, childApp } = family;
    const placeId = randomUUID();
    family.database.db
      .insert(locationPlaces)
      .values({
        id: placeId,
        familyId: family.familyId,
        name: "School",
        latitude: 52.2299,
        longitude: 21.0124,
        radiusM: 150,
        createdBy: parent.member.id,
        createdAt: NOW,
        updatedAt: NOW,
      })
      .run();

    await upload(family, childApp, [fix(family)]);

    expect((await memberOnMap(family, parent, child))?.latest?.placeName).toEqual({
      kind: "place",
      placeId,
      name: "School",
    });
  });

  it("names the road and area near the newest position from the map file", async () => {
    const family = await positionsFamily();
    const { parent, child, childApp } = family;
    const at = tileUnder(52.2297, 21.0122, 12);
    const tile = vectorTile(at, {
      roads: [
        {
          properties: { kind: "major_road", name: "Marszałkowska" },
          line: [
            [52.2297, 21.008],
            [52.2297, 21.016],
          ],
        },
      ],
      places: [{ properties: { kind: "locality", name: "Warszawa" }, point: [52.23, 21.012] }],
    });
    await installMapFile(
      new MapFileStore(join(family.dataDir, "maps")),
      buildArchive([{ ...at, bytes: gzipSync(tile) }]).bytes,
    );

    await upload(family, childApp, [fix(family)]);

    expect((await memberOnMap(family, parent, child))?.latest?.placeName).toEqual({
      kind: "near",
      road: "Marszałkowska",
      area: "Warszawa",
    });
  });

  it("shows a Child without control as location off 2 hours after their newest position", async () => {
    const family = await positionsFamily();
    const { parent, child, childApp } = family;
    expect(await memberOnMap(family, parent, child)).toEqual({
      memberId: child.member.id,
      isYou: false,
      state: "sharing",
    });
    const position = fix(family, 0);
    await upload(family, childApp, [position]);

    family.clock.advance({ minutes: 119 });
    expect((await memberOnMap(family, parent, child))?.state).toBe("sharing");

    family.clock.advance({ minutes: 1 });
    expect(await memberOnMap(family, parent, child)).toEqual({
      memberId: child.member.id,
      isYou: false,
      state: "location-off",
      latest: expect.objectContaining({ recordedAt: position.recordedAt }),
    });
  });
});

describe("GET /api/v1/location/members/:memberId/history", () => {
  it("gives the path only from the times the member shared with the caller; the caller's own is all theirs", async () => {
    const family = await positionsFamily();
    const { parent, otherParent, child } = family;
    const parentApp = { bearer: await family.signInApp(parent) };
    await answered(call(family, parent, calls.changeSharing([otherParent.member.id])));
    family.clock.advance({ minutes: 10 });
    const before = fix(family, 5);
    await upload(family, parentApp, [before]);

    await answered(
      call(family, parent, calls.changeSharing([otherParent.member.id, child.member.id])),
    );
    family.clock.advance({ minutes: 10 });
    const after = fix(family, 5);
    await upload(family, parentApp, [after]);

    expect(await historyOf(family, otherParent, parent)).toEqual([
      before.recordedAt,
      after.recordedAt,
    ]);
    expect(await historyOf(family, child, parent)).toEqual([after.recordedAt]);
    expect(await historyOf(family, parent, parent)).toEqual([before.recordedAt, after.recordedAt]);
  });

  it("refuses a range that ends before it starts, a member who doesn't share with the caller, and an unknown one", async () => {
    const family = await positionsFamily();
    const { parent, otherParent, child } = family;

    expectProblem(
      await call(family, parent, calls.history(child.member.id, NOW, NOW)),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, child, calls.history(otherParent.member.id, new Date(0), NOW)),
      403,
      problemTypes.notSharedWithYou,
    );
    expectProblem(
      await call(family, parent, calls.history(randomUUID(), new Date(0), NOW)),
      404,
      problemTypes.notFound,
    );
  });
});

describe("PUT /api/v1/location/watching", () => {
  it("keeps the member's phone live while a map that may see them shows them, for 2 minutes a renewal", async () => {
    const family = await positionsFamily();
    const { parent, child, childApp } = family;
    const sibling = await family.makeSignedInMember({ role: "child" });

    await expectStatus(call(family, sibling, calls.watch([child.member.id])), 204);
    expect((await upload(family, childApp, [fix(family)])).watched).toBe(false);

    await expectStatus(call(family, parent, calls.watch([child.member.id])), 204);
    expect((await upload(family, childApp, [fix(family)])).watched).toBe(true);

    family.clock.advance({ minutes: 3 });
    expect((await upload(family, childApp, [fix(family)])).watched).toBe(false);

    await expectStatus(call(family, parent, calls.watch([child.member.id])), 204);
    await expectStatus(call(family, parent, calls.watch([])), 204);
    expect((await upload(family, childApp, [fix(family)])).watched).toBe(false);
  });
});

function historyDeletedAudit(family: LocationFamily): {
  actorMemberId: string | null;
  targetMemberId: string | null;
}[] {
  return family.database.db
    .select({ actorMemberId: auditLog.actorMemberId, targetMemberId: auditLog.targetMemberId })
    .from(auditLog)
    .where(and(eq(auditLog.type, "location.history-deleted"), eq(auditLog.outcome, "succeeded")))
    .all();
}

describe("DELETE /api/v1/location/members/:memberId/history", () => {
  it("lets the member delete their own history, the newest position too", async () => {
    const family = await positionsFamily();
    const { parent, otherParent, child, childApp } = family;
    await upload(family, childApp, [fix(family, 2), fix(family, 1)]);
    family.published.length = 0;

    await expectStatus(call(family, child, calls.deleteHistory(child.member.id)), 204);

    expect(await memberOnMap(family, parent, child)).toEqual({
      memberId: child.member.id,
      isYou: false,
      state: "sharing",
    });
    expect(await historyOf(family, child, child)).toEqual([]);
    expect(positionChangedAudiences(family, child)).toEqual([idsOf(parent, otherParent)]);
    expect(historyDeletedAudit(family)).toEqual([]);
  });

  it("lets a Parent delete a Child's without control, which the audit log records", async () => {
    const family = await positionsFamily();
    const { parent, child, childApp } = family;
    await upload(family, childApp, [fix(family)]);

    await expectStatus(call(family, parent, calls.deleteHistory(child.member.id)), 204);

    expect(await historyOf(family, parent, child)).toEqual([]);
    expect(historyDeletedAudit(family)).toEqual([
      { actorMemberId: parent.member.id, targetMemberId: child.member.id },
    ]);
  });

  it("refuses anyone else, and an unknown member", async () => {
    const family = await positionsFamily();
    const { parent, otherParent, child } = family;

    expectProblem(
      await call(family, child, calls.deleteHistory(parent.member.id)),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, otherParent, calls.deleteHistory(parent.member.id)),
      403,
      problemTypes.forbidden,
    );
    await expectStatus(call(family, parent, calls.setControl(child.member.id, true)), 204);
    expectProblem(
      await call(family, parent, calls.deleteHistory(child.member.id)),
      403,
      problemTypes.forbidden,
    );
    expectProblem(
      await call(family, parent, calls.deleteHistory(randomUUID())),
      404,
      problemTypes.notFound,
    );
    expect(historyDeletedAudit(family)).toEqual([]);
  });
});

describe("PUT /api/v1/location/phone-state", () => {
  it("is for the mobile app only", async () => {
    const family = await positionsFamily();

    expectProblem(
      await call(family, family.child, calls.phoneState("location-off")),
      403,
      problemTypes.mobileAppOnly,
    );
  });

  it("tells the Parents once when a Child without control turns location off, and shows it on the map until it is back", async () => {
    const family = await positionsFamily();
    const { parent, otherParent, child, childApp } = family;
    await upload(family, childApp, [fix(family)]);

    await expectStatus(call(family, childApp, calls.phoneState("location-off")), 204);
    await expectStatus(call(family, childApp, calls.phoneState("location-off")), 204);

    for (const viewer of [parent, otherParent]) {
      expect(await locationNotificationsOf(family, viewer)).toEqual([
        expect.objectContaining({
          type: "location.child-location-off",
          itemId: child.member.id,
          params: { childName: "Ola" },
          bodyKey: "notifications.childLocationOff.locationOffBody",
        }),
      ]);
    }
    expect((await memberOnMap(family, parent, child))?.state).toBe("location-off");

    await expectStatus(call(family, childApp, calls.phoneState("ok")), 204);
    expect((await memberOnMap(family, parent, child))?.state).toBe("sharing");

    await expectStatus(call(family, childApp, calls.phoneState("permission-revoked")), 204);
    expect(
      (await locationNotificationsOf(family, parent))
        .map((each) => each.bodyKey)
        .toSorted((a, b) => (a ?? "").localeCompare(b ?? "")),
    ).toEqual([
      "notifications.childLocationOff.locationOffBody",
      "notifications.childLocationOff.permissionRevokedBody",
    ]);
    expect(await locationNotificationsOf(family, child)).toEqual([]);
  });

  it("tells nobody about a member who decides about their own location", async () => {
    const family = await positionsFamily();
    const { parent, child, childApp } = family;
    await expectStatus(call(family, parent, calls.setControl(child.member.id, true)), 204);

    await expectStatus(call(family, childApp, calls.phoneState("location-off")), 204);

    expect(
      (await locationNotificationsOf(family, parent)).filter(
        (each) => each.type === "location.child-location-off",
      ),
    ).toEqual([]);
  });
});

/** A {@link positionsFamily} on fake timeouts, so the reminder timer wakes when the test moves time on. */
async function reminderFamily(): Promise<PositionsFamily> {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  return positionsFamily();
}

/** Moves the clock and the timeouts on together. */
async function advance(family: LocationFamily, minutes: number): Promise<void> {
  family.clock.advance({ minutes });
  await vi.advanceTimersByTimeAsync(minutes * MINUTE_MS);
}

async function locationOffNotices(
  family: LocationFamily,
  member: SignedInTestMember,
): Promise<unknown[]> {
  return (await locationNotificationsOf(family, member)).filter(
    (each) => each.type === "location.child-location-off",
  );
}

describe("the child-location-off reminder", () => {
  it("tells the Parents 2 hours after the Child's newest position, each new position putting it off", async () => {
    const family = await reminderFamily();
    const { parent, otherParent, child, childApp } = family;
    await upload(family, childApp, [fix(family, 0)]);

    await advance(family, 60);
    await upload(family, childApp, [fix(family, 0)]);
    await advance(family, 119);
    expect(await locationOffNotices(family, parent)).toEqual([]);

    await advance(family, 2);
    for (const viewer of [parent, otherParent]) {
      expect(await locationOffNotices(family, viewer)).toEqual([
        expect.objectContaining({
          itemId: child.member.id,
          params: { childName: "Ola" },
          bodyKey: "notifications.childLocationOff.body",
        }),
      ]);
    }
    expect(await locationOffNotices(family, child)).toEqual([]);
  });

  it("isn't told once the Child's history is deleted or they decide about their own location", async () => {
    const family = await reminderFamily();
    const { parent, child, childApp } = family;
    await upload(family, childApp, [fix(family, 0)]);
    await expectStatus(call(family, child, calls.deleteHistory(child.member.id)), 204);
    await advance(family, 121);
    expect(await locationOffNotices(family, parent)).toEqual([]);

    await upload(family, childApp, [fix(family, 0)]);
    await expectStatus(call(family, parent, calls.setControl(child.member.id, true)), 204);
    await advance(family, 121);
    expect(await locationOffNotices(family, parent)).toEqual([]);
  });

  it("tells the Parents of a phone silent since before a Parent took control back", async () => {
    const family = await reminderFamily();
    const { parent, otherParent, child, childApp } = family;
    await expectStatus(call(family, parent, calls.setControl(child.member.id, true)), 204);
    await upload(family, childApp, [fix(family, 0)]);

    await advance(family, 60);
    await expectStatus(call(family, parent, calls.setControl(child.member.id, false)), 204);
    await advance(family, 59);
    expect(await locationOffNotices(family, parent)).toEqual([]);

    await advance(family, 2);
    for (const viewer of [parent, otherParent]) {
      expect(await locationOffNotices(family, viewer)).toHaveLength(1);
    }
  });

  it("tells nobody when the location was off already as a Parent took control back", async () => {
    const family = await reminderFamily();
    const { parent, child, childApp } = family;
    await expectStatus(call(family, parent, calls.setControl(child.member.id, true)), 204);
    await upload(family, childApp, [fix(family, 0)]);

    await advance(family, 121);
    await expectStatus(call(family, parent, calls.setControl(child.member.id, false)), 204);
    await advance(family, 2);

    expect(await locationOffNotices(family, parent)).toEqual([]);
    expect((await memberOnMap(family, parent, child))?.state).toBe("location-off");
  });

  it("keeps a reminder that is due but not sent yet when the family is settled", async () => {
    const family = await reminderFamily();
    const { parent, child, childApp } = family;
    await upload(family, childApp, [fix(family, 0)]);

    family.clock.advance({ minutes: 121 });
    family.definition.permissionChanged?.({
      tx: family.database.db,
      familyId: family.familyId,
      memberId: child.member.id,
    });
    await vi.advanceTimersByTimeAsync(MINUTE_MS);

    expect(await locationOffNotices(family, parent)).toHaveLength(1);
  });
});
