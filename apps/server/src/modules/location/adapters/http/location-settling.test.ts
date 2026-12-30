import type { ConnectionWithToken } from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import type { SignedInTestMember } from "../../../../../test/support/members.ts";
import { SqliteConnectionsChoiceRepository } from "../sqlite/sqlite-connections-choice-repository.ts";
import {
  ownTrackTables,
  SqlitePrivateTrackRepository,
} from "../sqlite/sqlite-private-track-repository.ts";
import {
  answered,
  call,
  closeLocationFamilies,
  expectStatus,
  locationNotificationsOf,
} from "./location-routes.fixtures.ts";
import {
  AWAY,
  fix,
  MINUTE_MS,
  pass,
  remindersFamily,
  shareWith,
  upload,
  type RemindersFamily,
} from "./location-reminders.fixtures.ts";

afterEach(closeLocationFamilies);

/** The module's hourly chores, as the server runs them. */
async function anHourPasses(family: RemindersFamily): Promise<void> {
  pass(family, 60);
  for (const chore of family.definition.hourlyChores ?? []) await chore.run();
}

/** Dad's yes from before it could cover times when nobody sees him. */
function giveOlderYes(family: RemindersFamily): void {
  new SqliteConnectionsChoiceRepository(family.database.db).save(
    family.familyId,
    family.dad.member.id,
    { mayKnow: true, mayKnowSince: null, withoutSharingSince: null },
  );
}

async function connectHomeAssistant(family: RemindersFamily): Promise<void> {
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  await answered<ConnectionWithToken>(
    call(family, admin, {
      method: "POST",
      url: "/api/v1/integrations/connections",
      payload: { name: "Home Assistant", abilities: { knowWhoIsHome: true } },
    }),
    201,
  );
}

async function questionsTo(family: RemindersFamily, member: SignedInTestMember): Promise<number> {
  const told = await locationNotificationsOf(family, member);
  return told.filter(({ bodyKey }) => bodyKey?.endsWith("askWithoutSharingBody")).length;
}

async function remindDadOnLeaving(family: RemindersFamily): Promise<void> {
  await expectStatus(
    call(family, family.dad, {
      method: "POST",
      url: "/api/v1/location/reminders",
      payload: {
        text: "Take the keys",
        memberId: family.dad.member.id,
        when: "leave",
        place: { kind: "place", placeId: family.shop.id },
      },
    }),
    201,
  );
}

function ownTrackOf(family: RemindersFamily) {
  return new SqlitePrivateTrackRepository(family.database.db, ownTrackTables).latestOf(
    family.familyId,
    family.dad.member.id,
  );
}

describe("an older yes to integrations", () => {
  it("is asked about once, when the last person stops seeing the member", async () => {
    const family = await remindersFamily();
    await connectHomeAssistant(family);
    await shareWith(family, [family.mum]);
    giveOlderYes(family);
    await anHourPasses(family);
    expect(await questionsTo(family, family.dad)).toBe(0);

    await shareWith(family, []);
    await anHourPasses(family);
    expect(await questionsTo(family, family.dad)).toBe(1);
  });

  it("isn't asked about while nothing asks for places, or location is Off", async () => {
    const family = await remindersFamily();
    giveOlderYes(family);
    await shareWith(family, []);
    expect(await questionsTo(family, family.dad)).toBe(0);

    await expectStatus(
      call(family, family.dad, {
        method: "PUT",
        url: "/api/v1/location/switch",
        payload: { to: "off" },
      }),
      200,
    );
    await connectHomeAssistant(family);
    await anHourPasses(family);
    expect(await questionsTo(family, family.dad)).toBe(0);
  });
});

describe("the own track", () => {
  it("starts from the shared position, so a reminder set there comes on the first leave", async () => {
    const family = await remindersFamily();
    await shareWith(family, [family.mum]);
    pass(family, 1);
    await upload(family, [fix(family, family.shop)]);
    pass(family, 1);
    await remindDadOnLeaving(family);

    pass(family, 10);
    await upload(family, [fix(family, AWAY)]);
    const told = await locationNotificationsOf(family, family.dad);
    expect(told.map(({ bodyKey }) => bodyKey)).toEqual(["notifications.reminder.you.left"]);
    expect(ownTrackOf(family)).toBeUndefined();
  });

  it("is cleared at once by a pause, and stays so when the pause ends", async () => {
    const family = await remindersFamily();
    await shareWith(family, [family.mum]);
    pass(family, 1);
    await upload(family, [fix(family, family.shop)]);
    await remindDadOnLeaving(family);
    expect(ownTrackOf(family)).toBeDefined();

    const until = new Date(family.clock.now().getTime() + 30 * MINUTE_MS).toISOString();
    await expectStatus(
      call(family, family.dad, {
        method: "PUT",
        url: "/api/v1/location/switch",
        payload: { to: "paused", until },
      }),
      200,
    );
    expect(ownTrackOf(family)).toBeUndefined();
    await anHourPasses(family);
    expect(ownTrackOf(family)).toBeUndefined();
  });
});
