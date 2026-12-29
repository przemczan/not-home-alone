import { randomUUID } from "node:crypto";
import {
  LOCATION_MODULE_KEY,
  placeChangedEvent,
  placeDeletedEvent,
  problemTypes,
  type Place,
  type PlaceAlert,
  type UploadedPosition,
  type UploadPositionsResult,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import type { SignedInTestMember } from "../../../../../test/support/members.ts";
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
});

/** The fake clock's now, a day after the family was made, so every sharing period began before. */
const NOW = new Date("2027-03-10T10:00:00.000Z");
const MINUTE_MS = 60 * 1000;
/** About a metre of latitude, anywhere. */
const METRE_IN_DEGREES = 1 / 111_195;
const HOME = { latitude: 52.2297, longitude: 21.0122 };

interface PlacesFamily extends LocationFamily {
  /** A Parent and admin. */
  readonly dad: SignedInTestMember;
  readonly mum: SignedInTestMember;
  /** A Child without control, who shares with both Parents. */
  readonly ola: SignedInTestMember;
  /** A Child whom Ola doesn't share with. */
  readonly kuba: SignedInTestMember;
  readonly olaApp: Sender;
}

/** `kubaPermission` is set while Dad's sign-in is still recent, as an admin's change needs. */
async function placesFamily(
  kubaPermission: "none" | "view" | "edit" = "edit",
): Promise<PlacesFamily> {
  const family = await locationFamily();
  family.clock.set(new Date(NOW.getTime() - 24 * 60 * MINUTE_MS));
  const dad = await family.makeSignedInMember({
    role: "parent",
    isAdmin: true,
    displayName: "Dad",
  });
  const mum = await family.makeSignedInMember({ role: "parent", displayName: "Mum" });
  const ola = await family.makeSignedInMember({ role: "child", displayName: "Ola" });
  const kuba = await family.makeSignedInMember({ role: "child", displayName: "Kuba" });
  if (kubaPermission !== "edit") {
    await expectStatus(call(family, dad, calls.setPermission(kuba, kubaPermission)), 200);
  }
  family.clock.set(NOW);
  const olaApp = { bearer: await family.signInApp(ola) };
  family.published.length = 0;
  return { ...family, dad, mum, ola, kuba, olaApp };
}

const calls = {
  list: (): Call => ({ method: "GET", url: "/api/v1/location/places" }),
  add: (payload: object): Call => ({ method: "POST", url: "/api/v1/location/places", payload }),
  change: (placeId: string, payload: object): Call => ({
    method: "PATCH",
    url: `/api/v1/location/places/${placeId}`,
    payload,
  }),
  delete: (placeId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/location/places/${placeId}`,
  }),
  getAlerts: (): Call => ({ method: "GET", url: "/api/v1/location/place-alerts" }),
  setAlerts: (alerts: readonly PlaceAlert[]): Call => ({
    method: "PUT",
    url: "/api/v1/location/place-alerts",
    payload: { alerts },
  }),
  upload: (positions: readonly UploadedPosition[]): Call => ({
    method: "POST",
    url: "/api/v1/location/positions",
    payload: { positions },
  }),
  changeSharing: (shareWith: readonly string[], pausedUntil: string | null = null): Call => ({
    method: "PUT",
    url: "/api/v1/location/sharing",
    payload: { shareWith, pausedUntil, stopped: false, checkInRecipients: [] },
  }),
  createTemporaryShare: (memberIds: readonly string[]): Call => ({
    method: "POST",
    url: "/api/v1/location/temporary-shares",
    payload: { memberIds, until: null },
  }),
  setPermission: (member: SignedInTestMember, permission: "none" | "view" | "edit"): Call => ({
    method: "PUT",
    url: `/api/v1/members/${member.member.id}/permissions`,
    payload: { permissions: { [LOCATION_MODULE_KEY]: permission } },
  }),
};

async function addPlace(
  family: LocationFamily,
  by: SignedInTestMember,
  payload: object = { name: "Home", ...HOME },
): Promise<Place> {
  return answered<Place>(call(family, by, calls.add(payload)), 201);
}

/** A fix the distance north of home, taken `minutesAgo` before the clock's now. */
function fix(family: LocationFamily, metresNorth: number, minutesAgo = 1): UploadedPosition {
  return {
    id: randomUUID(),
    recordedAt: new Date(family.clock.now().getTime() - minutesAgo * MINUTE_MS).toISOString(),
    latitude: HOME.latitude + metresNorth * METRE_IN_DEGREES,
    longitude: HOME.longitude,
    accuracyM: 12,
    mode: "still",
    batteryPercent: 80,
  };
}

async function upload(
  family: LocationFamily,
  sender: Sender,
  positions: readonly UploadedPosition[],
): Promise<UploadPositionsResult> {
  return answered<UploadPositionsResult>(call(family, sender, calls.upload(positions)));
}

async function setAlerts(
  family: LocationFamily,
  member: SignedInTestMember,
  alerts: readonly PlaceAlert[],
): Promise<void> {
  await expectStatus(call(family, member, calls.setAlerts(alerts)), 200);
}

function alert(
  place: Place,
  about: SignedInTestMember,
  on: { readonly onArrive?: boolean; readonly onLeave?: boolean },
): PlaceAlert {
  return {
    placeId: place.id,
    memberId: about.member.id,
    onArrive: on.onArrive ?? false,
    onLeave: on.onLeave ?? false,
  };
}

/** The member's arrive and leave notifications, oldest first, as type and params. */
async function placeAlertsOf(
  family: LocationFamily,
  member: SignedInTestMember,
): Promise<{ type: string; itemId: string | null; params: unknown; link: string | null }[]> {
  return (await locationNotificationsOf(family, member))
    .filter((each) => each.type === "location.arrived" || each.type === "location.left")
    .toReversed()
    .map(({ type, itemId, params, link }) => ({ type, itemId, params, link }));
}

describe("the places routes", () => {
  it("add a place with a radius of 150 m and the pin icon by default, by its creator, and tell everyone with view", async () => {
    const family = await placesFamily();
    const { ola } = family;

    const place = await addPlace(family, ola);

    expect(place).toEqual({
      id: place.id,
      name: "Home",
      ...HOME,
      radiusM: 150,
      icon: "pin",
      createdBy: ola.member.id,
      connectionsMayKnow: false,
    });
    expect(family.published).toEqual([
      {
        event: { type: placeChangedEvent.type, placeId: place.id },
        options: { audience: { kind: "module" } },
      },
    ]);
  });

  it("list the places by name to every member with view", async () => {
    const family = await placesFamily("view");
    await addPlace(family, family.mum, { name: "School", ...HOME, radiusM: 300, icon: "school" });
    await addPlace(family, family.ola, { name: "Home", ...HOME });

    const { places } = await answered<{ places: Place[] }>(call(family, family.kuba, calls.list()));

    expect(places.map((place) => [place.name, place.radiusM, place.icon])).toEqual([
      ["Home", 150, "pin"],
      ["School", 300, "school"],
    ]);
  });

  it("refuse a radius out of range", async () => {
    const family = await placesFamily();

    expectProblem(
      await call(family, family.mum, calls.add({ name: "Home", ...HOME, radiusM: 40 })),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(family, family.mum, calls.add({ name: "Home", ...HOME, radiusM: 1001 })),
      400,
      problemTypes.validationFailed,
    );
  });

  it("change any field of a place, by any member with edit", async () => {
    const family = await placesFamily();
    const place = await addPlace(family, family.mum);
    family.published.length = 0;

    const changed = await answered<Place>(
      call(
        family,
        family.kuba,
        calls.change(place.id, { name: "Flat", radiusM: 500, icon: "family-home" }),
      ),
    );

    expect(changed).toEqual({ ...place, name: "Flat", radiusM: 500, icon: "family-home" });
    expect(family.published.map(({ event }) => event)).toEqual([
      { type: placeChangedEvent.type, placeId: place.id },
    ]);
    expectProblem(
      await call(family, family.mum, calls.change(randomUUID(), { name: "Flat" })),
      404,
      problemTypes.notFound,
    );
  });

  it("let only the creator, a Parent or an admin delete a place, with its alerts", async () => {
    const family = await placesFamily();
    const { mum, dad, ola, kuba } = family;
    const mumsPlace = await addPlace(family, mum);
    const kubasPlace = await addPlace(family, kuba, { name: "Training", ...HOME });
    const olasPlace = await addPlace(family, ola, { name: "School", ...HOME });
    await setAlerts(family, mum, [alert(olasPlace, ola, { onArrive: true })]);
    family.published.length = 0;

    expectProblem(
      await call(family, kuba, calls.delete(mumsPlace.id)),
      403,
      problemTypes.forbidden,
    );
    await expectStatus(call(family, kuba, calls.delete(kubasPlace.id)), 204);
    await expectStatus(call(family, mum, calls.delete(olasPlace.id)), 204);
    await expectStatus(call(family, dad, calls.delete(mumsPlace.id)), 204);

    expect(family.published.map(({ event }) => event)).toEqual([
      { type: placeDeletedEvent.type, placeId: kubasPlace.id },
      { type: placeDeletedEvent.type, placeId: olasPlace.id },
      { type: placeDeletedEvent.type, placeId: mumsPlace.id },
    ]);
    expect(await answered<{ alerts: PlaceAlert[] }>(call(family, mum, calls.getAlerts()))).toEqual({
      alerts: [],
    });
    expect(await answered<{ places: Place[] }>(call(family, mum, calls.list()))).toEqual({
      places: [],
    });
    expectProblem(await call(family, dad, calls.delete(mumsPlace.id)), 404, problemTypes.notFound);
  });
});

describe("the alerts routes", () => {
  it("answer the caller's own alerts as stored, leaving out one with neither on", async () => {
    const family = await placesFamily();
    const { mum, dad, ola } = family;
    const home = await addPlace(family, mum);

    const stored = await answered<{ alerts: PlaceAlert[] }>(
      call(
        family,
        mum,
        calls.setAlerts([
          alert(home, ola, { onArrive: true, onLeave: true }),
          alert(home, dad, {}),
        ]),
      ),
    );

    expect(stored).toEqual({ alerts: [alert(home, ola, { onArrive: true, onLeave: true })] });
    expect(await answered(call(family, mum, calls.getAlerts()))).toEqual(stored);
    expect(await answered(call(family, dad, calls.getAlerts()))).toEqual({ alerts: [] });
  });

  it("refuse an unknown place, a member without access or the caller, and a pair named twice", async () => {
    const family = await placesFamily("none");
    const { mum, ola, kuba } = family;
    const home = await addPlace(family, mum);

    expectProblem(
      await call(
        family,
        mum,
        calls.setAlerts([
          { placeId: randomUUID(), memberId: ola.member.id, onArrive: true, onLeave: false },
        ]),
      ),
      404,
      problemTypes.notFound,
    );
    for (const member of [mum, kuba]) {
      expectProblem(
        await call(family, mum, calls.setAlerts([alert(home, member, { onArrive: true })])),
        422,
        problemTypes.locationMemberNotAllowed,
      );
    }
    expectProblem(
      await call(
        family,
        mum,
        calls.setAlerts([
          alert(home, ola, { onArrive: true }),
          alert(home, ola, { onLeave: true }),
        ]),
      ),
      400,
      problemTypes.validationFailed,
    );
    expect(await answered(call(family, mum, calls.getAlerts()))).toEqual({ alerts: [] });
  });
});

describe("arrive and leave alerts", () => {
  it("tell the members who chose them and whom the member shares with, and nobody else", async () => {
    const family = await placesFamily();
    const { mum, dad, ola, kuba, olaApp } = family;
    const home = await addPlace(family, dad);
    for (const member of [mum, kuba]) {
      await setAlerts(family, member, [alert(home, ola, { onArrive: true })]);
    }
    await upload(family, olaApp, [fix(family, 1_000, 2)]);

    await upload(family, olaApp, [fix(family, 20)]);

    expect(await placeAlertsOf(family, mum)).toEqual([
      {
        type: "location.arrived",
        itemId: home.id,
        params: { memberName: "Ola", placeName: "Home" },
        link: `/location/places/${home.id}`,
      },
    ]);
    expect(await placeAlertsOf(family, kuba)).toEqual([]);
    expect(await placeAlertsOf(family, dad)).toEqual([]);
    expect(await placeAlertsOf(family, ola)).toEqual([]);
  });

  it("follow a temporary share", async () => {
    const family = await placesFamily();
    const { kuba, ola, olaApp } = family;
    const home = await addPlace(family, kuba);
    await setAlerts(family, kuba, [alert(home, ola, { onArrive: true })]);
    await expectStatus(call(family, ola, calls.createTemporaryShare([kuba.member.id])), 201);

    await upload(family, olaApp, [fix(family, 20)]);

    expect((await placeAlertsOf(family, kuba)).map((each) => each.type)).toEqual([
      "location.arrived",
    ]);
  });

  it("send nothing during a pause, nor of the pause itself", async () => {
    const family = await placesFamily();
    const { mum, dad } = family;
    const dadApp = { bearer: await family.signInApp(dad) };
    const home = await addPlace(family, mum);
    await expectStatus(call(family, dad, calls.changeSharing([mum.member.id])), 200);
    await setAlerts(family, mum, [alert(home, dad, { onArrive: true, onLeave: true })]);
    await upload(family, dadApp, [fix(family, 20, 0)]);
    const pausedUntil = new Date(NOW.getTime() + 60 * MINUTE_MS).toISOString();
    await expectStatus(call(family, dad, calls.changeSharing([mum.member.id], pausedUntil)), 200);

    const paused = await upload(family, dadApp, [fix(family, 1_000, 0)]);

    expect(paused.sharing).toBe("paused");
    expect((await placeAlertsOf(family, mum)).map((each) => each.type)).toEqual([
      "location.arrived",
    ]);
  });

  it("tell of a leave only past the margin beyond the radius", async () => {
    const family = await placesFamily();
    const { mum, ola, olaApp } = family;
    const home = await addPlace(family, mum);
    await setAlerts(family, mum, [alert(home, ola, { onLeave: true })]);
    await upload(family, olaApp, [fix(family, 20, 10)]);

    await upload(family, olaApp, [fix(family, 180, 5)]);
    expect(await placeAlertsOf(family, mum)).toEqual([]);

    await upload(family, olaApp, [fix(family, 250, 1)]);
    expect((await placeAlertsOf(family, mum)).map((each) => each.type)).toEqual(["location.left"]);
  });

  it("check late positions in the order they were taken, and ignore ones older than the newest", async () => {
    const family = await placesFamily();
    const { mum, ola, olaApp } = family;
    const home = await addPlace(family, mum);
    await setAlerts(family, mum, [alert(home, ola, { onArrive: true, onLeave: true })]);

    // Sent newest first: inside a minute ago, away five minutes ago.
    await upload(family, olaApp, [fix(family, 20, 1), fix(family, 1_000, 5)]);
    expect((await placeAlertsOf(family, mum)).map((each) => each.type)).toEqual([
      "location.arrived",
    ]);

    await upload(family, olaApp, [fix(family, 1_000, 3)]);
    expect((await placeAlertsOf(family, mum)).map((each) => each.type)).toEqual([
      "location.arrived",
    ]);
  });

  it("tell nobody that a member is at a place added while they were already there", async () => {
    const family = await placesFamily();
    const { mum, ola, olaApp } = family;
    await upload(family, olaApp, [fix(family, 20, 5)]);
    const home = await addPlace(family, mum);
    await setAlerts(family, mum, [alert(home, ola, { onArrive: true, onLeave: true })]);

    await upload(family, olaApp, [fix(family, 30, 1)]);
    expect(await placeAlertsOf(family, mum)).toEqual([]);

    // Moving the pin away takes them out of it, silently too; their next fix there is no leave.
    await expectStatus(
      call(family, mum, calls.change(home.id, { latitude: HOME.latitude + 0.05 })),
      200,
    );
    family.clock.advance({ minutes: 1 });
    await upload(family, olaApp, [fix(family, 30, 0)]);
    expect(await placeAlertsOf(family, mum)).toEqual([]);
  });
});

describe("the place link target and search", () => {
  it("resolve a place by its name, and nothing for a deleted place or a member", async () => {
    const family = await placesFamily();
    const { mum, ola } = family;
    const home = await addPlace(family, mum, { name: "Home sweet home", ...HOME });
    await addPlace(family, mum, { name: "School", ...HOME });
    const school = await addPlace(family, mum, { name: "Old school", ...HOME });
    const reader = { memberId: ola.member.id, role: "child" as const, isAdmin: false };
    const { linkTarget, search } = family.definition;
    const context = { familyId: family.familyId, member: reader };
    const searched = { ...context, limit: 20, outsideCalendars: false, reaches: () => true };

    expect(linkTarget?.resolve({ ...context, itemId: home.id })).toEqual({
      title: "Home sweet home",
      path: `/location/places/${home.id}`,
    });
    expect(linkTarget?.resolve({ ...context, itemId: ola.member.id })).toBeUndefined();
    expect(search?.find({ ...searched, query: "SCHOOL" }).map((each) => each.title)).toEqual([
      "Old school",
      "School",
    ]);
    expect(search?.find({ ...searched, query: "school" })[0]?.path).toBe(
      `/location/places/${school.id}`,
    );

    await expectStatus(call(family, mum, calls.delete(home.id)), 204);
    expect(linkTarget?.resolve({ ...context, itemId: home.id })).toBeUndefined();
  });
});
