import type { LocationMember } from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import {
  ownTrackTables,
  SqlitePrivateTrackRepository,
} from "../sqlite/sqlite-private-track-repository.ts";
import {
  AWAY,
  fix,
  MINUTE_MS,
  pass,
  remindersFamily,
  setReminder,
  shareWith,
  SHOP,
  upload,
  turnLocationOn,
} from "./location-reminders.fixtures.ts";
import {
  answered,
  call,
  closeLocationFamilies,
  expectStatus,
  locationNotificationsOf,
} from "./location-routes.fixtures.ts";

afterEach(closeLocationFamilies);

describe("reminders at a place, as the phone's positions come", () => {
  it("come once to their owner alone, with the text and the place, when the arrival is sent again", async () => {
    const family = await remindersFamily();
    const { dad, mum } = family;
    turnLocationOn(family, dad);
    setReminder(family, dad, dad);
    pass(family, 5);
    expect(await upload(family, [fix(family, AWAY)])).toEqual({
      refused: [],
      watched: false,
      sharing: "off",
      location: "on",
      sendForOwnReminders: true,
      sendFor: ["own-reminders"],
    });
    pass(family, 5);

    const arrival = [fix(family, SHOP)];
    // Once it came, the phone has nothing left to send for.
    expect((await upload(family, arrival)).sendForOwnReminders).toBe(false);
    await upload(family, arrival);

    const [told, ...others] = await locationNotificationsOf(family, dad);
    expect(others).toEqual([]);
    expect(told).toMatchObject({
      type: "location.reminder",
      bodyKey: "notifications.reminder.you.arrived",
      params: { text: "Buy batteries", placeName: "Shop" },
    });
    expect(await locationNotificationsOf(family, mum)).toEqual([]);
  });

  it("show nobody else a position sent for them alone, also once sharing is back on", async () => {
    const family = await remindersFamily();
    const { dad, mum, shop } = family;
    turnLocationOn(family, dad);
    setReminder(family, dad, dad, { repeat: "every-time" });
    setReminder(family, mum, dad);
    await expectStatus(
      call(family, mum, {
        method: "PUT",
        url: "/api/v1/location/place-alerts",
        payload: {
          alerts: [{ placeId: shop.id, memberId: dad.member.id, onArrive: true, onLeave: true }],
        },
      }),
      200,
    );
    pass(family, 5);
    await upload(family, [fix(family, AWAY)]);
    await expectStatus(
      call(family, mum, {
        method: "POST",
        url: `/api/v1/location/members/${dad.member.id}/locate`,
      }),
      403,
    );
    pass(family, 5);
    const queued = [fix(family, SHOP, 2)];
    await shareWith(family, [mum]);
    family.published.length = 0;

    expect(await upload(family, queued)).toMatchObject({ refused: [], sharing: "on" });

    expect((await locationNotificationsOf(family, dad)).map((each) => each.type)).toEqual([
      "location.reminder",
    ]);
    expect(await locationNotificationsOf(family, mum)).toEqual([]);
    expect(family.published).toEqual([
      {
        event: { type: "location.reminders-changed" },
        options: { audience: { kind: "members", memberIds: [dad.member.id] } },
      },
    ]);
    const { members } = await answered<{ members: LocationMember[] }>(
      call(family, mum, { method: "GET", url: "/api/v1/location/members" }),
    );
    const onMap = members.find((each) => each.memberId === dad.member.id);
    expect(onMap?.state).toBe("sharing");
    expect(onMap?.latest).toBeUndefined();
    const from = new Date(family.clock.now().getTime() - 60 * MINUTE_MS).toISOString();
    const to = new Date(family.clock.now().getTime() + MINUTE_MS).toISOString();
    const history = await answered<{ positions: unknown[] }>(
      call(family, mum, {
        method: "GET",
        url: `/api/v1/location/members/${dad.member.id}/history?from=${from}&to=${to}`,
      }),
    );
    expect(history.positions).toEqual([]);
  });

  it("about someone else come from what they share, and only while they still do", async () => {
    const family = await remindersFamily();
    const { dad, mum } = family;
    await shareWith(family, [mum]);
    setReminder(family, mum, dad, { text: "Give Dad the letter", repeat: "every-time" });
    pass(family, 5);
    await upload(family, [fix(family, AWAY)]);
    pass(family, 5);
    await upload(family, [fix(family, SHOP)]);
    expect(await locationNotificationsOf(family, mum)).toMatchObject([
      {
        bodyKey: "notifications.reminder.other.arrived",
        params: { text: "Give Dad the letter", memberName: "Dad", placeName: "Shop" },
      },
    ]);

    pass(family, 5);
    await upload(family, [fix(family, AWAY)]);
    pass(family, 5);
    const queued = [fix(family, SHOP, 1)];
    await shareWith(family, []);
    expect(await upload(family, queued)).toMatchObject({ refused: [], sharing: "off" });
    expect(await locationNotificationsOf(family, mum)).toHaveLength(1);
  });

  it("come late with a later upload still inside, and not at all once the member left", async () => {
    const family = await remindersFamily();
    const { dad } = family;
    turnLocationOn(family, dad);
    setReminder(family, dad, dad);
    pass(family, 5);
    await upload(family, [fix(family, AWAY)]);
    pass(family, 60);
    // Noticed late, then left before a recent position said they were still there.
    await upload(family, [fix(family, SHOP, 40)]);
    await upload(family, [fix(family, AWAY, 5)]);
    expect(await locationNotificationsOf(family, dad)).toEqual([]);

    pass(family, 60);
    await upload(family, [fix(family, SHOP, 35)]);
    expect(await locationNotificationsOf(family, dad)).toEqual([]);
    await upload(family, [fix(family, SHOP, 30)]);
    expect(await locationNotificationsOf(family, dad)).toHaveLength(1);
  });

  it("don't come after the switch was off for an arrival noticed before", async () => {
    const family = await remindersFamily();
    const { dad } = family;
    turnLocationOn(family, dad);
    setReminder(family, dad, dad);
    pass(family, 5);
    await upload(family, [fix(family, AWAY)]);
    pass(family, 60);
    await upload(family, [fix(family, SHOP, 40)]);
    for (const on of [false, true]) {
      await expectStatus(
        call(family, dad, {
          method: "PUT",
          url: "/api/v1/location/reminders/own-location",
          payload: { on },
        }),
        200,
      );
    }
    pass(family, 5);
    await upload(family, [fix(family, AWAY)]);
    expect(await locationNotificationsOf(family, dad)).toEqual([]);
  });

  it("don't come for a member who was at the place already", async () => {
    const family = await remindersFamily();
    const { dad } = family;
    turnLocationOn(family, dad);
    setReminder(family, dad, dad, { repeat: "every-time" });
    // The track's first position only says where they are.
    await upload(family, [fix(family, SHOP)]);
    setReminder(family, dad, dad, { text: "Set at the shop" });
    pass(family, 5);
    await upload(family, [fix(family, SHOP)]);
    expect(await locationNotificationsOf(family, dad)).toEqual([]);
  });

  it("stay set when their notification can't be made", async () => {
    let fails = true;
    const family = await remindersFamily((platform) => ({
      notifications: {
        ...platform.notifications,
        notify: (request) => {
          if (fails) throw new Error("No notification can be made.");
          return platform.notifications.notify(request);
        },
      },
    }));
    const { dad } = family;
    turnLocationOn(family, dad);
    setReminder(family, dad, dad);
    pass(family, 5);
    await upload(family, [fix(family, AWAY)]);
    pass(family, 5);
    const arrival = {
      method: "POST",
      url: "/api/v1/location/positions",
      payload: { positions: [fix(family, SHOP)] },
    } as const;
    await expectStatus(call(family, family.dadApp, arrival), 500);

    fails = false;
    await expectStatus(call(family, family.dadApp, arrival), 200);
    expect(await locationNotificationsOf(family, dad)).toHaveLength(1);
  });

  it("don't come when a place is added or moved around the member", async () => {
    const family = await remindersFamily();
    const { dad, mum, shop } = family;
    turnLocationOn(family, dad);
    setReminder(family, dad, dad, { place: { kind: "any", icon: "shopping" } });
    pass(family, 5);
    await upload(family, [fix(family, AWAY)]);
    await answered(
      call(family, mum, {
        method: "PATCH",
        url: `/api/v1/location/places/${shop.id}`,
        payload: AWAY,
      }),
    );
    await answered(
      call(family, mum, {
        method: "POST",
        url: "/api/v1/location/places",
        payload: { ...SHOP, ...AWAY, name: "Market" },
      }),
      201,
    );
    pass(family, 5);
    await upload(family, [fix(family, AWAY)]);
    expect(await locationNotificationsOf(family, dad)).toEqual([]);
  });

  it("read a track that goes with the member's history", async () => {
    const family = await remindersFamily();
    const { dad, familyId } = family;
    turnLocationOn(family, dad);
    setReminder(family, dad, dad);
    await upload(family, [fix(family, SHOP)]);
    const track = new SqlitePrivateTrackRepository(family.database.db, ownTrackTables);
    expect(track.insideOf(familyId, dad.member.id).size).toBe(1);

    await expectStatus(
      call(family, dad, {
        method: "DELETE",
        url: `/api/v1/location/members/${dad.member.id}/history`,
      }),
      204,
    );

    expect(track.latestOf(familyId, dad.member.id)).toBeUndefined();
    expect(track.insideOf(familyId, dad.member.id).size).toBe(0);
  });
});
