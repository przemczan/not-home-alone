import { randomUUID } from "node:crypto";
import {
  problemTypes,
  REMINDERS_SET_MAX,
  type AddReminder,
  type OwnLocationForReminders,
  type Reminder,
  type ReminderList,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import type { SignedInTestMember } from "../../../../../test/support/members.ts";
import {
  SqliteReminderPhoneRepository,
  SqliteReminderRepository,
} from "../sqlite/sqlite-reminder-repositories.ts";
import {
  AWAY,
  fix,
  pass,
  remindersFamily,
  setReminder,
  shareWith,
  SHOP,
  upload,
  turnLocationOn,
  type RemindersFamily,
} from "./location-reminders.fixtures.ts";
import {
  answered,
  call,
  closeLocationFamilies,
  expectProblem,
  expectStatus,
  locationNotificationsOf,
  signInOnSharedDevice,
  type Call,
  type Sender,
} from "./location-routes.fixtures.ts";

afterEach(closeLocationFamilies);

const REMINDERS_URL = "/api/v1/location/reminders";
const DAY_MINUTES = 24 * 60;

const calls = {
  list: (): Call => ({ method: "GET", url: REMINDERS_URL }),
  add: (reminder: AddReminder): Call => ({
    method: "POST",
    url: REMINDERS_URL,
    payload: reminder,
  }),
  change: (id: string, changes: object): Call => ({
    method: "PATCH",
    url: `${REMINDERS_URL}/${id}`,
    payload: changes,
  }),
  delete: (id: string): Call => ({ method: "DELETE", url: `${REMINDERS_URL}/${id}` }),
  restore: (id: string): Call => ({ method: "POST", url: `${REMINDERS_URL}/${id}/restore` }),
  setAgain: (id: string): Call => ({ method: "POST", url: `${REMINDERS_URL}/${id}/set-again` }),
  useOwnLocation: (on: boolean): Call => ({
    method: "PUT",
    url: `${REMINDERS_URL}/own-location`,
    payload: { on },
  }),
  locationOff: (): Call => ({
    method: "PUT",
    url: "/api/v1/location/switch",
    payload: { to: "off" },
  }),
  reportPhone: (canSend: boolean): Call => ({
    method: "PUT",
    url: `${REMINDERS_URL}/phone`,
    payload: { canSend },
  }),
};

function atTheShop(family: RemindersFamily, subject: SignedInTestMember): AddReminder {
  return {
    text: "Buy batteries",
    memberId: subject.member.id,
    when: "arrive",
    place: { kind: "place", placeId: family.shop.id },
  };
}

async function listOf(family: RemindersFamily, sender: Sender): Promise<ReminderList> {
  return answered<ReminderList>(call(family, sender, calls.list()));
}

/** Why the sender's only reminder can't work, or null. */
async function reasonFor(family: RemindersFamily, sender: Sender): Promise<string | null> {
  const { reminders } = await listOf(family, sender);
  expect(reminders).toHaveLength(1);
  return reminders[0]?.notWorking?.reason ?? null;
}

async function setPermission(
  family: RemindersFamily,
  member: SignedInTestMember,
  permission: "view" | "edit",
): Promise<void> {
  const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  await expectStatus(
    call(family, admin, {
      method: "PUT",
      url: `/api/v1/members/${member.member.id}/permissions`,
      payload: { permissions: { location: permission } },
    }),
    200,
  );
}

describe("a member's own reminders", () => {
  it("are added, changed, deleted, restored and listed by their owner alone", async () => {
    const family = await remindersFamily();
    const { dad, mum } = family;
    await shareWith(family, [mum]);
    const added = await answered<Reminder>(
      call(family, mum, calls.add({ ...atTheShop(family, dad), text: "  Give Dad the letter " })),
      201,
    );
    expect(added).toEqual({
      ...atTheShop(family, dad),
      id: expect.any(String),
      text: "Give Dad the letter",
      repeat: "once",
      link: null,
      group: "set",
      setAt: family.clock.now().toISOString(),
      lastCameAt: null,
      notWorking: null,
    });

    const changes = {
      when: "leave",
      place: { kind: "any", icon: "shopping" },
      repeat: "every-time",
    };
    const changed = await answered<Reminder>(call(family, mum, calls.change(added.id, changes)));
    expect(changed).toEqual({ ...added, ...changes });

    expect((await listOf(family, dad)).reminders).toEqual([]);
    for (const theirs of [
      calls.change(added.id, { text: "Mine" }),
      calls.delete(added.id),
      calls.restore(added.id),
      calls.setAgain(added.id),
    ]) {
      expectProblem(await call(family, dad, theirs), 404, problemTypes.notFound);
    }

    await expectStatus(call(family, mum, calls.delete(added.id)), 204);
    expect((await listOf(family, mum)).reminders).toEqual([]);
    expect(await answered(call(family, mum, calls.restore(added.id)))).toEqual(changed);
    expect((await listOf(family, mum)).reminders).toEqual([changed]);
  });

  it("can be set again once they came", async () => {
    const family = await remindersFamily();
    const { dad } = family;
    turnLocationOn(family, dad);
    const { id } = await answered<Reminder>(
      call(family, dad, calls.add(atTheShop(family, dad))),
      201,
    );
    pass(family, 5);
    await upload(family, [fix(family, AWAY)]);
    pass(family, 5);
    await upload(family, [fix(family, SHOP)]);
    const cameAt = family.clock.now().toISOString();
    expect((await listOf(family, dad)).reminders).toMatchObject([
      { id, group: "came", lastCameAt: cameAt, notWorking: null },
    ]);

    pass(family, 5);
    const again = await answered<Reminder>(call(family, dad, calls.setAgain(id)));
    expect(again).toMatchObject({ setAt: family.clock.now().toISOString(), lastCameAt: cameAt });
    expect(again.group).not.toBe("came");
    await upload(family, [fix(family, AWAY)]);
    pass(family, 5);
    await upload(family, [fix(family, SHOP)]);
    expect(await locationNotificationsOf(family, dad)).toHaveLength(2);
  });

  it("are refused about someone the map doesn't show, at an unknown place, and past the most set", async () => {
    const family = await remindersFamily();
    const { dad, mum } = family;
    expectProblem(
      await call(family, mum, calls.add(atTheShop(family, dad))),
      422,
      problemTypes.locationMemberNotAllowed,
    );
    const nowhere = { kind: "place", placeId: randomUUID() } as const;
    expectProblem(
      await call(family, mum, calls.add({ ...atTheShop(family, mum), place: nowhere })),
      404,
      problemTypes.notFound,
    );
    for (let set = 0; set < REMINDERS_SET_MAX; set += 1) setReminder(family, mum, mum);
    expectProblem(
      await call(family, mum, calls.add(atTheShop(family, mum))),
      409,
      problemTypes.tooManyReminders,
    );
  });

  it("need edit only when they are about their owner", async () => {
    const family = await remindersFamily();
    const { dad, mum } = family;
    await shareWith(family, [mum]);
    setReminder(family, mum, mum);
    await setPermission(family, mum, "view");
    expect(await reasonFor(family, mum)).toBe("view-only");
    expectProblem(
      await call(family, mum, calls.add(atTheShop(family, mum))),
      403,
      problemTypes.modulePermissionTooLow,
    );
    await answered(call(family, mum, calls.add(atTheShop(family, dad))), 201);
  });

  it("link a private item, but never a private note", async () => {
    const family = await remindersFamily();
    const { mum } = family;
    const task = await answered<{ id: string }>(
      call(family, mum, {
        method: "POST",
        url: "/api/v1/tasks",
        payload: { title: "Buy a present", private: true },
      }),
      201,
    );
    const note = await answered<{ id: string }>(
      call(family, mum, {
        method: "POST",
        url: "/api/v1/notes/notes",
        payload: { title: "Secret", text: "" },
      }),
      201,
    );
    const linking = (module: string, itemId: string): Call =>
      calls.add({ ...atTheShop(family, mum), link: { module, itemId } });

    const added = await answered<Reminder>(call(family, mum, linking("tasks", task.id)), 201);
    expect(added.link).toMatchObject({ state: "available", title: "Buy a present" });
    const refused = await call(family, mum, linking("notes", note.id));
    expectProblem(refused, 400, problemTypes.validationFailed);
    expect(refused.json()).toMatchObject({ reasons: ["link-not-available"] });
  });
});

describe('the switch "Use my location for my own reminders"', () => {
  it("turns location On with nobody seeing them, and never off", async () => {
    const family = await remindersFamily();
    const { dad } = family;
    setReminder(family, dad, dad);
    await expectStatus(call(family, dad, calls.locationOff()), 200);
    expect((await listOf(family, dad)).ownLocation).toEqual({ on: false, blockedBy: null });
    expect(await upload(family, [fix(family, SHOP)])).toMatchObject({
      refused: [{ reason: "not-sharing" }],
      sendForOwnReminders: false,
    });

    for (const on of [true, false]) {
      expect(
        await answered<OwnLocationForReminders>(call(family, dad, calls.useOwnLocation(on))),
      ).toEqual({ on: true, blockedBy: null });
    }
    expect(await upload(family, [fix(family, SHOP)])).toMatchObject({
      refused: [],
      sharing: "off",
      sendForOwnReminders: true,
    });
  });

  it("is refused while someone chosen would see them", async () => {
    const family = await remindersFamily();
    const { dad, mum } = family;
    await shareWith(family, [mum]);
    await expectStatus(call(family, dad, calls.locationOff()), 200);
    expectProblem(
      await call(family, dad, calls.useOwnLocation(true)),
      409,
      problemTypes.locationOff,
    );
    expect((await listOf(family, dad)).ownLocation).toEqual({ on: false, blockedBy: null });
  });

  it("can't be turned on from a shared device, or by a Child without control", async () => {
    const family = await remindersFamily();
    const shared = await signInOnSharedDevice(family, family.dad);
    const child = await family.makeSignedInMember({ role: "child" });
    await expectStatus(call(family, family.dad, calls.locationOff()), 200);
    for (const [sender, blockedBy, problem] of [
      [shared, "shared-device", problemTypes.sharedDevice],
      [child, "child-without-control", problemTypes.childWithoutControl],
    ] as const) {
      expectProblem(await call(family, sender, calls.useOwnLocation(true)), 403, problem);
      expect((await listOf(family, sender)).ownLocation).toEqual({ on: false, blockedBy });
    }
  });
});

describe("why a reminder can't work", () => {
  it("follows what the member's own phones reported", async () => {
    const family = await remindersFamily();
    const { dad, dadApp, mum } = family;
    setReminder(family, dad, dad);
    await expectStatus(call(family, dad, calls.locationOff()), 200);
    expect(await reasonFor(family, dad)).toBe("own-location-not-used");
    await expectStatus(call(family, dadApp, calls.reportPhone(true)), 200);
    await answered(call(family, dad, calls.useOwnLocation(true)));
    // It reported before it was needed, so it doesn't know yet that it is to send.
    expect(await reasonFor(family, dad)).toBe("waiting-for-phone");

    expect(await answered(call(family, dadApp, calls.reportPhone(true)))).toEqual({
      sendForOwnReminders: true,
    });
    expect(await reasonFor(family, dad)).toBeNull();
    await expectStatus(
      call(family, dadApp, {
        method: "PUT",
        url: "/api/v1/location/phone-state",
        payload: { state: "permission-revoked" },
      }),
      204,
    );
    expect(await reasonFor(family, dad)).toBe("phone-permission-missing");
    expectProblem(
      await call(family, mum, calls.reportPhone(true)),
      403,
      problemTypes.mobileAppOnly,
    );
  });

  it("asks to update an app that never reported, only while its member doesn't share", async () => {
    const family = await remindersFamily();
    const { dad, dadApp, mum } = family;
    turnLocationOn(family, dad);
    setReminder(family, dad, dad);
    expect(await reasonFor(family, dad)).toBe("app-too-old");
    await shareWith(family, [mum]);
    expect(await reasonFor(family, dad)).toBeNull();

    await shareWith(family, []);
    await expectStatus(call(family, dadApp, calls.reportPhone(false)), 200);
    expect(await reasonFor(family, dad)).toBe("no-android-phone");
    expect(await reasonFor(family, await signInOnSharedDevice(family, dad))).toBe("shared-device");
  });

  it("counts only the member's own app sessions still signed in", async () => {
    const family = await remindersFamily();
    const { dad, dadApp, mum } = family;
    for (const member of [dad, mum]) {
      turnLocationOn(family, member);
      setReminder(family, member, member);
    }
    // Mum has only a browser.
    expect(await reasonFor(family, mum)).toBe("no-android-phone");
    expect(await reasonFor(family, dad)).toBe("app-too-old");
    await expectStatus(call(family, dadApp, { method: "DELETE", url: "/api/v1/session" }), 200);
    expect(await reasonFor(family, dad)).toBe("no-android-phone");

    await family.signInApp(mum);
    expect(await reasonFor(family, mum)).toBe("app-too-old");
  });

  it("says no more about someone else than the map does", async () => {
    const family = await remindersFamily();
    const { dad, mum } = family;
    setReminder(family, mum, dad);
    expect(await reasonFor(family, mum)).toBe("person-not-shown");

    await shareWith(family, [mum]);
    const until = new Date(family.clock.now().getTime() + 60 * 60 * 1000).toISOString();
    await expectStatus(
      call(family, dad, {
        method: "PUT",
        url: "/api/v1/location/sharing",
        payload: {
          shareWith: [mum.member.id],
          pausedUntil: until,
          stopped: false,
          checkInRecipients: [],
        },
      }),
      200,
    );
    const { reminders } = await listOf(family, mum);
    expect(reminders[0]?.notWorking).toEqual({ reason: "person-paused", pausedUntil: until });
  });
});

describe("the hourly clean-up of reminders", () => {
  it("removes those that came 30 days ago or were deleted a day ago, and ended sessions' phones", async () => {
    const family = await remindersFamily();
    const { dad, dadApp, familyId } = family;
    const cleanUp = async (): Promise<void> => {
      for (const chore of family.definition.hourlyChores ?? []) await chore.run();
    };
    const now = family.clock.now();
    setReminder(family, dad, dad, { text: "Came", status: "came", lastCameAt: now });
    setReminder(family, dad, dad, { text: "Repeats", repeat: "every-time", lastCameAt: now });
    const deleted = await answered<Reminder>(
      call(family, dad, calls.add(atTheShop(family, dad))),
      201,
    );
    await expectStatus(call(family, dad, calls.delete(deleted.id)), 204);
    await expectStatus(call(family, dadApp, calls.reportPhone(true)), 200);
    const phones = new SqliteReminderPhoneRepository(family.database.db);
    const reminders = new SqliteReminderRepository(family.database.db);
    const textsLeft = (): string[] =>
      reminders.listOf(familyId, dad.member.id).map((each) => each.text);

    pass(family, DAY_MINUTES);
    await cleanUp();
    expect(phones.list(familyId)).toHaveLength(1);
    await expectStatus(call(family, dadApp, { method: "DELETE", url: "/api/v1/session" }), 200);
    pass(family, 1);
    await cleanUp();
    expect(phones.list(familyId)).toEqual([]);
    expect(reminders.restore(familyId, dad.member.id, deleted.id)).toBe(false);
    expect(textsLeft().toSorted()).toEqual(["Came", "Repeats"]);

    pass(family, 29 * DAY_MINUTES);
    await cleanUp();
    expect(textsLeft()).toEqual(["Repeats"]);
  });
});
