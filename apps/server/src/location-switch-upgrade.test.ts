import { randomBytes } from "node:crypto";
import type { LocationSharing, NotificationPage, Place } from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { makeFamily, type Family, type SignedInTestMember } from "../test/support/members.ts";
import { apiHeaders, migratedDatabase } from "./test-support/test-app.ts";

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map((family) => family.close()));
});

async function stop(): Promise<void> {
  await families.pop()?.close();
}

async function send(
  family: Family,
  { cookie }: SignedInTestMember,
  method: "GET" | "POST" | "PUT",
  path: string,
  payload?: object,
) {
  const response = await family.app.inject({
    method,
    url: `/api/v1${path}`,
    headers: { ...apiHeaders, cookie },
    ...(payload === undefined ? {} : { payload }),
  });
  expect(response.statusCode, response.body).toBeLessThan(300);
  return response;
}

async function toldTo(family: Family, member: SignedInTestMember) {
  const page = (await send(family, member, "GET", "/notifications")).json<NotificationPage>();
  return page.notifications
    .filter(({ type }) => type === "location.your-location")
    .map(({ bodyKey, params }) => ({ bodyKey, params }));
}

async function stateOf(family: Family, member: SignedInTestMember) {
  return (await send(family, member, "GET", "/location/sharing")).json<LocationSharing>().location;
}

describe("the first start with one location switch", () => {
  it("moves each member's settings and tells them once what changed, when Location is on", async () => {
    const options = { database: migratedDatabase(), secretKey: randomBytes(32) };
    const start = async () => {
      const family = await makeFamily(options);
      families.push(family);
      return family;
    };
    const run = (sql: string, ...values: string[]) =>
      options.database.sqlite.prepare(sql).run(...values);

    const before = await start();
    const mum = await before.makeSignedInMember({ role: "parent", isAdmin: true });
    const dad = await before.makeSignedInMember({ role: "parent" });
    const gran = await before.makeSignedInMember({ role: "parent" });
    const kid = await before.makeSignedInMember({ role: "child" });
    const place = (
      await send(before, mum, "POST", "/location/places", {
        name: "Shop",
        latitude: 52,
        longitude: 21,
        icon: "shopping",
      })
    ).json<Place>();
    await send(before, dad, "POST", "/location/reminders", {
      text: "Buy batteries",
      memberId: dad.member.id,
      when: "arrive",
      place: { kind: "place", placeId: place.id },
    });
    const switchLocation = (family: Family, on: boolean) =>
      send(family, mum, "PUT", "/modules/location/switch", { on });
    await switchLocation(before, false);
    await stop();

    // What the migration leaves of a server from before: Dad stopped sharing and allowed his own
    // reminders, Gran shared with nobody, Mum only allowed reminders and never opened the module.
    run("DELETE FROM location_sharing");
    for (const [memberId, stopped] of [
      [dad.member.id, "1"],
      [gran.member.id, "0"],
    ] as const) {
      run(
        "INSERT INTO location_sharing (family_id, member_id, stopped) SELECT id, ?, ? FROM families",
        memberId,
        stopped,
      );
    }
    for (const { member } of [dad, mum, kid]) {
      run(
        "INSERT INTO location_own_reminder_consents (family_id, member_id, since) SELECT id, ?, 0 FROM families",
        member.id,
      );
    }
    run("INSERT INTO location_switch_upgrades (family_id) SELECT id FROM families");

    const whileOff = await start();
    expect(await toldTo(whileOff, dad)).toEqual([]);
    await switchLocation(whileOff, true);
    await stop();
    await start();
    await stop();
    const after = await start();

    expect(await stateOf(after, dad)).toBe("off");
    expect(await stateOf(after, gran)).toBe("off");
    expect(await stateOf(after, mum)).toBe("on");
    expect(await stateOf(after, kid)).toBe("on");
    expect(await toldTo(after, dad)).toEqual([
      { bodyKey: "notifications.yourLocation.stopped.reminders", params: { count: 1 } },
    ]);
    for (const member of [gran, mum, kid]) expect(await toldTo(after, member)).toEqual([]);
    const consents = options.database.sqlite
      .prepare("SELECT member_id FROM location_own_reminder_consents WHERE member_id = ?")
      .all(kid.member.id);
    expect(consents).toEqual([]);
  });
});
