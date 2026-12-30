import { randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  EVENTS_PATH,
  LOCATION_MODULE_KEY,
  problemTypes,
  serverMessageSchema,
  type ChangeLocationSwitch,
  type ConnectionWithToken,
  type ConnectionsChoice,
  type Place,
  type PlacesForConnections,
  type ServerMessage,
  type UploadedPosition,
  type UploadPositionsResult,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import type { SignedInTestMember } from "../../../../../test/support/members.ts";
import { SqliteConnectionsChoiceRepository } from "../sqlite/sqlite-connections-choice-repository.ts";
import {
  answered,
  call,
  closeLocationFamilies,
  expectProblem,
  expectStatus,
  locationFamily,
  locationNotificationsOf,
  signInOnSharedDevice,
  type Call,
  type LocationFamily,
  type Published,
  type Sender,
} from "./location-routes.fixtures.ts";

afterEach(async () => {
  await closeLocationFamilies();
});

/** The fake clock's now, a day after the family was made, so every sharing period began before. */
const NOW = new Date("2027-03-10T10:00:00.000Z");
const MINUTE_MS = 60 * 1000;
const HOME = { latitude: 52.2297, longitude: 21.0122 };
/** About 11 km north of Home. */
const WORK = { latitude: 52.3297, longitude: 21.0122 };

const placeEvents = ["location.member-arrived-at-place", "location.member-left-place"];

interface HomeFamily extends LocationFamily {
  /** A Parent and admin, who shares with Mum. */
  readonly dad: SignedInTestMember;
  /** A Parent, who shares with Dad. */
  readonly mum: SignedInTestMember;
  /** A Child without control, who shares with both Parents. */
  readonly ola: SignedInTestMember;
  /** The members' apps, which send their positions. */
  readonly apps: ReadonlyMap<SignedInTestMember, Sender>;
  /** The ticked place, and one that isn't. */
  readonly home: Place;
  readonly work: Place;
  /** A connection with the ability to know. */
  readonly homeAssistant: Sender;
}

const calls = {
  places: (): Call => ({ method: "GET", url: "/api/v1/integrations/places" }),
  whoIsHome: (): Call => ({ method: "GET", url: "/api/v1/integrations/home-or-away" }),
  choice: (of: string): Call => ({ method: "GET", url: `/api/v1/location/connections/${of}` }),
  setChoice: (of: string, mayKnow: boolean): Call => ({
    method: "PUT",
    url: `/api/v1/location/connections/${of}`,
    payload: { mayKnow },
  }),
  shareWith: (
    viewer: SignedInTestMember,
    change: { readonly pausedUntil?: string; readonly stopped?: boolean } = {},
  ): Call => ({
    method: "PUT",
    url: "/api/v1/location/sharing",
    payload: {
      shareWith: [viewer.member.id],
      pausedUntil: null,
      stopped: false,
      checkInRecipients: [],
      ...change,
    },
  }),
  addPlace: (name: string, where: typeof HOME): Call => ({
    method: "POST",
    url: "/api/v1/location/places",
    payload: { name, ...where },
  }),
  changePlace: (placeId: string, payload: object): Call => ({
    method: "PATCH",
    url: `/api/v1/location/places/${placeId}`,
    payload,
  }),
  deletePlace: (placeId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/location/places/${placeId}`,
  }),
  tick: (placeId: string): Call => ({
    method: "PUT",
    url: `/api/v1/location/places/${placeId}/connections`,
  }),
  untick: (placeId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/location/places/${placeId}/connections`,
  }),
  setControl: (child: SignedInTestMember, decidesOwnLocation: boolean): Call => ({
    method: "PUT",
    url: `/api/v1/location/members/${child.member.id}/control`,
    payload: { decidesOwnLocation },
  }),
  useOwnLocation: (): Call => ({
    method: "PUT",
    url: "/api/v1/location/reminders/own-location",
    payload: { on: true },
  }),
  remindOnLeaving: (member: SignedInTestMember, placeId: string): Call => ({
    method: "POST",
    url: "/api/v1/location/reminders",
    payload: {
      text: "Take the keys",
      memberId: member.member.id,
      when: "leave",
      place: { kind: "place", placeId },
    },
  }),
  sendingPhone: (canSendFor: readonly string[]): Call => ({
    method: "PUT",
    url: "/api/v1/location/sending/phone",
    payload: { canSendFor },
  }),
  shareWithNobody: (): Call => ({
    method: "PUT",
    url: "/api/v1/location/sharing",
    payload: { shareWith: [], pausedUntil: null, stopped: false, checkInRecipients: [] },
  }),
  makeConnection: (name: string, knowWhoIsHome: boolean): Call => ({
    method: "POST",
    url: "/api/v1/integrations/connections",
    payload: { name, abilities: { knowWhoIsHome } },
  }),
};

async function homeFamily(): Promise<HomeFamily> {
  const family = await locationFamily();
  family.clock.set(new Date(NOW.getTime() - 24 * 60 * MINUTE_MS));
  const dad = await family.makeSignedInMember({
    role: "parent",
    isAdmin: true,
    displayName: "Dad",
  });
  const mum = await family.makeSignedInMember({ role: "parent", displayName: "Mum" });
  const ola = await family.makeSignedInMember({ role: "child", displayName: "Ola" });
  await expectStatus(call(family, dad, calls.shareWith(mum)), 200);
  await expectStatus(call(family, mum, calls.shareWith(dad)), 200);
  const { token } = await answered<ConnectionWithToken>(
    call(family, dad, calls.makeConnection("Home Assistant", true)),
    201,
  );
  const added = await answered<Place>(call(family, dad, calls.addPlace("Home", HOME)), 201);
  const home = await answered<Place>(call(family, dad, calls.tick(added.id)));
  const work = await answered<Place>(call(family, dad, calls.addPlace("Secret work", WORK)), 201);
  family.clock.set(NOW);
  const apps = new Map<SignedInTestMember, Sender>();
  for (const member of [dad, mum, ola]) {
    apps.set(member, { bearer: await family.signInApp(member) });
  }
  return { ...family, dad, mum, ola, apps, home, work, homeAssistant: { bearer: token } };
}

function appOf(family: HomeFamily, member: SignedInTestMember): Sender {
  const app = family.apps.get(member);
  if (app === undefined) throw new Error("The member has no app.");
  return app;
}

/** The member's phone sends where they were, `minutesAgo` before the clock's now. */
async function isAt(
  family: HomeFamily,
  member: SignedInTestMember,
  where: typeof HOME,
  { minutesAgo = 0, accuracyM = 12 } = {},
): Promise<UploadPositionsResult> {
  const position: UploadedPosition = {
    id: randomUUID(),
    recordedAt: new Date(family.clock.now().getTime() - minutesAgo * MINUTE_MS).toISOString(),
    ...where,
    accuracyM,
    mode: "still",
    batteryPercent: 80,
  };
  return answered<UploadPositionsResult>(
    call(family, appOf(family, member), {
      method: "POST",
      url: "/api/v1/location/positions",
      payload: { positions: [position] },
    }),
  );
}

function later(family: HomeFamily, minutes: number): void {
  family.clock.set(new Date(family.clock.now().getTime() + minutes * MINUTE_MS));
}

async function choose(family: HomeFamily, member: SignedInTestMember, on = true): Promise<void> {
  await expectStatus(call(family, member, calls.setChoice("me", on)), 200);
}

/** A Parent chooses for Ola. */
async function chooseForOla(family: HomeFamily, on = true): Promise<void> {
  await expectStatus(call(family, family.dad, calls.setChoice(family.ola.member.id, on)), 200);
}

async function placesNow(family: HomeFamily): Promise<PlacesForConnections> {
  return answered<PlacesForConnections>(call(family, family.homeAssistant, calls.places()));
}

/** Whether the member is at Home, as connections are told it. */
async function atHome(family: HomeFamily, member: SignedInTestMember): Promise<string | undefined> {
  const { members } = await placesNow(family);
  return members
    .find(({ memberId }) => memberId === member.member.id)
    ?.places.find(({ placeId }) => placeId === family.home.id)?.state;
}

async function choiceOf(
  family: HomeFamily,
  member: SignedInTestMember,
): Promise<ConnectionsChoice> {
  return answered<ConnectionsChoice>(call(family, member, calls.choice("me")));
}

/** What connections were sent since the last call. */
function heard(family: HomeFamily): Published["event"][] {
  return family.published
    .splice(0)
    .map(({ event }) => event)
    .filter(({ type }) => placeEvents.includes(type));
}

/** The bodies of the member's notifications of what connections know, newest first. */
async function toldOf(family: HomeFamily, member: SignedInTestMember): Promise<object[]> {
  return (await locationNotificationsOf(family, member))
    .filter(({ type }) => type === "location.home-or-away")
    .map(({ bodyKey, params }) => ({ body: bodyKey?.split(".").at(-1), ...params }));
}

describe("the places members are at, as a connection reads them", () => {
  it("never name a place that isn't ticked or a member who hasn't chosen it", async () => {
    const family = await homeFamily();
    const { dad, mum, home, work } = family;
    await choose(family, dad);
    later(family, 10);
    await isAt(family, dad, HOME, { minutesAgo: 10 });
    await isAt(family, dad, WORK);
    await isAt(family, mum, HOME);

    const answer = await placesNow(family);
    expect(answer).toEqual({
      places: [{ id: home.id, name: "Home", icon: "pin" }],
      members: [{ memberId: dad.member.id, places: [{ placeId: home.id, state: "not-at" }] }],
    });
    // Arriving at the other place is no event either, only the leave of the ticked one.
    const events = heard(family);
    expect(events).toEqual([
      { type: "location.member-left-place", memberId: dad.member.id, placeId: home.id },
    ]);
    const toConnections = JSON.stringify([answer, events]);
    for (const secret of [work.id, work.name, mum.member.id]) {
      expect(toConnections).not.toContain(secret);
    }

    await expectStatus(call(family, dad, calls.untick(home.id)), 200);
    expect(await placesNow(family)).toEqual({
      places: [],
      members: [{ memberId: dad.member.id, places: [] }],
    });
  });

  it("keep not knowing apart from being at none", async () => {
    const family = await homeFamily();
    const { dad, mum } = family;
    await choose(family, dad);
    expect(await atHome(family, dad)).toBe("unknown");
    await isAt(family, dad, WORK);
    expect(await atHome(family, dad)).toBe("not-at");
    // Too inaccurate to tell whether it is inside.
    later(family, 1);
    await isAt(family, dad, HOME, { accuracyM: 2000 });
    expect(await atHome(family, dad)).toBe("unknown");
    later(family, 1);
    await isAt(family, dad, WORK);
    expect(await atHome(family, dad)).toBe("not-at");
    later(family, 121);
    expect(await atHome(family, dad)).toBe("unknown");
    expect(await choiceOf(family, dad)).toMatchObject({ unknownBecause: "no-recent-position" });

    // A yes given while sharing knows at once where they are, by what they share.
    await isAt(family, mum, HOME);
    await choose(family, mum);
    expect(await atHome(family, mum)).toBe("at");
  });

  it("needs the connection's ability", async () => {
    const family = await homeFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { token } = await answered<ConnectionWithToken>(
      call(family, admin, calls.makeConnection("Script", false)),
      201,
    );
    expectProblem(
      await call(family, { bearer: token }, calls.places()),
      403,
      problemTypes.connectionAbilityNeeded,
    );
  });

  it("are unknown for everyone while Location is off, and home or away always is", async () => {
    const family = await homeFamily();
    const { dad, home } = family;
    await choose(family, dad);
    await isAt(family, dad, HOME);
    const ended = {
      members: [{ memberId: dad.member.id, state: "unknown" }],
      everyoneOut: false,
    };
    expect(await answered(call(family, family.homeAssistant, calls.whoIsHome()))).toEqual(ended);

    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await expectStatus(
      call(family, admin, {
        method: "PUT",
        url: `/api/v1/modules/${LOCATION_MODULE_KEY}/switch`,
        payload: { on: false },
      }),
      200,
    );
    expect((await placesNow(family)).members).toEqual([
      { memberId: dad.member.id, places: [{ placeId: home.id, state: "unknown" }] },
    ]);
    expect(await answered(call(family, family.homeAssistant, calls.whoIsHome()))).toEqual(ended);
  });
});

describe("arriving at and leaving a ticked place", () => {
  it("is told, but never by the first position, one from before the yes or one over 30 minutes old", async () => {
    const family = await homeFamily();
    const { dad, home } = family;
    const about = { memberId: dad.member.id, placeId: home.id };
    await choose(family, dad);
    later(family, 60);
    await isAt(family, dad, WORK, { minutesAgo: 61 });
    expect(await atHome(family, dad)).toBe("unknown");
    await isAt(family, dad, HOME, { minutesAgo: 60 });
    await isAt(family, dad, WORK, { minutesAgo: 31 });
    expect(heard(family)).toEqual([]);
    expect(await atHome(family, dad)).toBe("not-at");
    await isAt(family, dad, HOME, { minutesAgo: 5 });
    await isAt(family, dad, WORK);
    expect(heard(family)).toEqual([
      { type: "location.member-arrived-at-place", ...about },
      { type: "location.member-left-place", ...about },
    ]);
  });

  it("starts anew after a pause, which nothing taken before or in it fills", async () => {
    const family = await homeFamily();
    const { dad, mum } = family;
    await choose(family, dad);
    await isAt(family, dad, HOME);
    const pausedUntil = new Date(family.clock.now().getTime() + 30 * MINUTE_MS).toISOString();
    later(family, 1);
    await expectStatus(call(family, dad, calls.shareWith(mum, { pausedUntil })), 200);
    expect(await atHome(family, dad)).toBe("unknown");
    expect(await choiceOf(family, dad)).toMatchObject({ unknownBecause: "not-sharing" });

    later(family, 40);
    expect(await isAt(family, dad, HOME, { minutesAgo: 20 })).toMatchObject({
      refused: [{ reason: "not-sharing" }],
    });
    // Mum saw them then, so she still gets it, late.
    expect(await isAt(family, dad, WORK, { minutesAgo: 40.5 })).toMatchObject({ refused: [] });
    await isAt(family, dad, HOME);
    expect(await atHome(family, dad)).toBe("at");
    expect(heard(family)).toEqual([]);
  });

  it("isn't told of a place ticked, moved or unticked, but the others who chose it are", async () => {
    const family = await homeFamily();
    const { dad, mum, ola, home, work } = family;
    await choose(family, dad);
    await choose(family, mum);
    await isAt(family, mum, HOME);
    expectProblem(await call(family, ola, calls.tick(work.id)), 403, problemTypes.forbidden);
    for (const [change, status] of [
      [calls.tick(work.id), 200],
      [calls.changePlace(work.id, HOME), 200],
      [calls.changePlace(work.id, { name: "Gym" }), 200],
      [calls.untick(work.id), 200],
      [calls.deletePlace(home.id), 204],
    ] as const) {
      later(family, 1);
      await expectStatus(call(family, dad, change), status);
    }

    expect(heard(family)).toEqual([]);
    const by = { memberName: "Dad" };
    expect(await toldOf(family, mum)).toEqual([
      { body: "placeDeletedBody", ...by, placeName: "Home" },
      { body: "placeUntickedBody", ...by, placeName: "Gym" },
      { body: "placeMovedBody", ...by, placeName: "Secret work" },
      { body: "placeTickedBody", ...by, placeName: "Secret work" },
    ]);
    expect(await toldOf(family, dad)).toEqual([]);
  });

  it("isn't replayed once too old, or once the member or a Parent turned it off", async () => {
    const family = await homeFamily();
    const { dad, home } = family;
    await choose(family, dad);
    later(family, 25);
    await isAt(family, dad, WORK, { minutesAgo: 25 });
    await family.app.listen({ host: "127.0.0.1", port: 0 });
    const first = await subscribed(family);
    await isAt(family, dad, HOME, { minutesAgo: 20 });
    expect((await subscribed(family, first)).events).toHaveLength(1);

    await expectStatus(call(family, dad, calls.untick(home.id)), 200);
    expect(await subscribed(family, first)).toMatchObject({ catchUp: "replayed", events: [] });
    await expectStatus(call(family, dad, calls.tick(home.id)), 200);
    await choose(family, dad, false);
    expect(await subscribed(family, first)).toMatchObject({ catchUp: "replayed", events: [] });
    await choose(family, dad);
    expect((await subscribed(family, first)).events).toHaveLength(1);
    later(family, 11);
    expect(await subscribed(family, first)).toMatchObject({ catchUp: "replayed", events: [] });
  });
});

type Subscribed = Extract<ServerMessage, { type: "subscribed" }>;
type LiveEvent = Extract<ServerMessage, { type: "event" }>["event"];

/** Home Assistant connects, subscribes to the places' events and gets what it missed since `from`. */
async function subscribed(
  family: HomeFamily,
  from?: Pick<Subscribed, "streamId" | "sequence">,
): Promise<Omit<Subscribed, "events"> & { readonly events: LiveEvent[] }> {
  const address = family.app.server.address();
  if (address === null || typeof address === "string") throw new Error("Not listening on a port");
  if (!("bearer" in family.homeAssistant)) throw new Error("Home Assistant has no token.");
  const socket = new WebSocket(`ws://127.0.0.1:${String(address.port)}${EVENTS_PATH}`, {
    headers: { authorization: `Bearer ${family.homeAssistant.bearer}` },
  });
  const messages: ServerMessage[] = [];
  socket.on("message", (data: Buffer) => {
    messages.push(serverMessageSchema.parse(JSON.parse(data.toString())));
  });
  await once(socket, "open");
  const resume = from && { streamId: from.streamId, sequence: from.sequence };
  socket.send(
    JSON.stringify({ type: "subscribe", events: placeEvents, ...(resume && { resume }) }),
  );
  // The second answer comes after everything the first one replays.
  socket.send(JSON.stringify({ type: "subscribe", events: placeEvents }));
  const answers = (): Subscribed[] => messages.filter((message) => message.type === "subscribed");
  while (answers().length < 2) await once(socket, "message");
  socket.close();
  await once(socket, "close");
  const [answer] = answers();
  if (answer === undefined) throw new Error("The socket didn't answer.");
  const events = messages.flatMap((message) => (message.type === "event" ? [message.event] : []));
  return { ...answer, events };
}

describe("sending for connections without sharing", () => {
  it("never reaches a family member, on the map, in history, in alerts or live", async () => {
    const family = await homeFamily();
    const { dad, mum, home } = family;
    await expectStatus(
      call(family, mum, {
        method: "PUT",
        url: "/api/v1/location/place-alerts",
        payload: {
          alerts: [{ placeId: home.id, memberId: dad.member.id, onArrive: true, onLeave: true }],
        },
      }),
      200,
    );
    await choose(family, dad);
    await expectStatus(call(family, dad, calls.shareWithNobody()), 200);
    later(family, 10);
    const app = appOf(family, dad);
    expect(await choiceOf(family, dad)).toMatchObject({ unknownBecause: "app-too-old" });
    expect(
      await answered(call(family, app, calls.sendingPhone(["connections", "something-newer"]))),
    ).toEqual({ sendFor: ["connections"] });
    family.published.splice(0);

    expect(await isAt(family, dad, WORK, { minutesAgo: 5 })).toMatchObject({
      refused: [],
      sharing: "off",
      sendForOwnReminders: false,
      sendFor: ["connections"],
    });
    await isAt(family, dad, HOME);

    expect(await atHome(family, dad)).toBe("at");
    // Only the phone's own member hears anything beside connections.
    const heardByOthers = family.published.filter(
      ({ options }) =>
        options.audience.kind === "module" ||
        (options.audience.kind === "members" &&
          options.audience.memberIds.some((id) => id !== dad.member.id)),
    );
    expect(heardByOthers).toEqual([]);
    expect(heard(family)).toEqual([
      { type: "location.member-arrived-at-place", memberId: dad.member.id, placeId: home.id },
    ]);
    expect((await locationNotificationsOf(family, mum)).map(({ type }) => type)).toEqual([]);
    const map = await answered<object>(
      call(family, mum, { method: "GET", url: "/api/v1/location/members" }),
    );
    expect(JSON.stringify(map)).not.toContain(String(HOME.latitude));
    // Sharing again shows nothing of what was sent only for connections.
    await expectStatus(call(family, dad, calls.shareWith(mum)), 200);
    const from = new Date(NOW.getTime() - 60 * MINUTE_MS).toISOString();
    const range = new URLSearchParams({ from, to: family.clock.now().toISOString() }).toString();
    expect(
      await answered(
        call(family, mum, {
          method: "GET",
          url: `/api/v1/location/members/${dad.member.id}/history?${range}`,
        }),
      ),
    ).toEqual({ positions: [] });
  });

  it("starts anew without an event, and ends with the choice, the last tick or the last asker", async () => {
    const family = await homeFamily();
    const { dad, home } = family;
    const app = appOf(family, dad);
    await choose(family, dad);
    await isAt(family, dad, WORK, { minutesAgo: 5 });
    await expectStatus(call(family, dad, calls.untick(home.id)), 200);
    await expectStatus(call(family, dad, calls.shareWithNobody()), 200);
    later(family, 5);
    const report = calls.sendingPhone(["own-reminders", "connections"]);
    expect(await answered(call(family, app, report))).toEqual({ sendFor: [] });
    expect((await isAt(family, dad, HOME)).refused).toMatchObject([{ reason: "not-sharing" }]);

    await expectStatus(call(family, dad, calls.tick(home.id)), 200);
    expect(await answered(call(family, app, report))).toEqual({ sendFor: ["connections"] });
    await isAt(family, dad, HOME);
    expect(await atHome(family, dad)).toBe("at");
    expect(heard(family)).toEqual([]);

    await choose(family, dad, false);
    expect(await isAt(family, dad, WORK)).toMatchObject({ sendFor: [] });
    await choose(family, dad);
    expect(await atHome(family, dad)).toBe("unknown");
  });

  it("feeds only the use it was allowed for", async () => {
    const family = await homeFamily();
    const { dad, home } = family;
    await expectStatus(call(family, dad, calls.shareWithNobody()), 200);
    const report = calls.sendingPhone(["own-reminders", "connections"]);
    await expectStatus(call(family, appOf(family, dad), report), 200);
    await expectStatus(call(family, dad, calls.useOwnLocation()), 200);
    await expectStatus(call(family, dad, calls.remindOnLeaving(dad, home.id)), 201);
    later(family, 5);
    await isAt(family, dad, HOME);
    // The yes comes after: what was sent for reminders before it stays unknown to connections.
    await choose(family, dad);
    expect(await atHome(family, dad)).toBe("unknown");
    later(family, 5);
    expect(await isAt(family, dad, HOME)).toMatchObject({
      sendForOwnReminders: true,
      sendFor: ["own-reminders", "connections"],
    });
    expect(await atHome(family, dad)).toBe("at");
  });
});

describe("what a phone is told to send for", () => {
  it("is nothing while Paused or Off, or for an older yes while nobody sees the member", async () => {
    const family = await homeFamily();
    const { dad, home } = family;
    const turn = (payload: ChangeLocationSwitch) =>
      expectStatus(
        call(family, dad, { method: "PUT", url: "/api/v1/location/switch", payload }),
        200,
      );
    const onWithNobody = { to: "on" as const, shareWith: [], temporaryShareIds: [] };
    const report = calls.sendingPhone(["own-reminders", "connections"]);
    await expectStatus(call(family, appOf(family, dad), report), 200);
    await turn({ ...onWithNobody, mayKnow: true });
    await expectStatus(call(family, dad, calls.remindOnLeaving(dad, home.id)), 201);
    later(family, 5);
    expect(await isAt(family, dad, HOME)).toMatchObject({
      refused: [],
      sharing: "off",
      location: "on",
      sendFor: ["own-reminders", "connections"],
    });

    const stopped = {
      refused: [{ reason: "not-sharing" }],
      sendForOwnReminders: false,
      sendFor: [],
    };
    const until = new Date(family.clock.now().getTime() + 30 * MINUTE_MS).toISOString();
    await turn({ to: "paused", until });
    expect(await isAt(family, dad, WORK)).toMatchObject({
      ...stopped,
      sharing: "paused",
      location: "paused",
    });
    await turn({ to: "off" });
    expect(await isAt(family, dad, WORK)).toMatchObject({
      ...stopped,
      sharing: "off",
      location: "off",
    });
    expect(await atHome(family, dad)).toBe("unknown");

    new SqliteConnectionsChoiceRepository(family.database.db).save(family.familyId, dad.member.id, {
      mayKnow: true,
      mayKnowSince: null,
      withoutSharingSince: null,
    });
    await turn(onWithNobody);
    expect(await isAt(family, dad, HOME)).toMatchObject({
      location: "on",
      sendFor: ["own-reminders"],
    });
    expect(await atHome(family, dad)).toBe("unknown");
    expect(heard(family)).toEqual([]);
  });
});

describe("a phone whose app is too old to send for connections", () => {
  it("tells them nothing of what it sends for reminders", async () => {
    const family = await homeFamily();
    const { dad, home } = family;
    await expectStatus(call(family, dad, calls.shareWithNobody()), 200);
    await expectStatus(call(family, dad, calls.useOwnLocation()), 200);
    await expectStatus(call(family, dad, calls.remindOnLeaving(dad, home.id)), 201);
    await choose(family, dad);
    const report = calls.sendingPhone(["own-reminders"]);
    await expectStatus(call(family, appOf(family, dad), report), 200);
    later(family, 10);
    expect(await isAt(family, dad, WORK, { minutesAgo: 5 })).toMatchObject({
      refused: [],
      sendFor: ["own-reminders"],
    });
    await isAt(family, dad, HOME);
    expect(heard(family)).toEqual([]);

    // Nor once an app that can takes its place.
    const newer = calls.sendingPhone(["own-reminders", "connections"]);
    await expectStatus(call(family, appOf(family, dad), newer), 200);
    expect(await atHome(family, dad)).toBe("unknown");
  });
});

describe("who chooses", () => {
  it("is a Parent for a Child without control, never beyond what they share", async () => {
    const family = await homeFamily();
    const { dad, mum, ola } = family;
    expectProblem(
      await call(family, ola, calls.setChoice("me", true)),
      403,
      problemTypes.childWithoutControl,
    );
    expectProblem(
      await call(family, dad, calls.setChoice(mum.member.id, true)),
      403,
      problemTypes.forbidden,
    );
    await chooseForOla(family);
    expect(await choiceOf(family, ola)).toMatchObject({
      mayKnow: true,
      withoutSharing: false,
      decidedBy: "parent",
    });
    expect(await toldOf(family, ola)).toEqual([{ body: "turnedOnBody", parentName: "Dad" }]);

    // With control the yes stays for what they share, until they say yes themselves.
    await expectStatus(call(family, dad, calls.setControl(ola, true)), 204);
    expect(await choiceOf(family, ola)).toMatchObject({ mayKnow: true, withoutSharing: false });
    await choose(family, ola);
    expect(await choiceOf(family, ola)).toMatchObject({ withoutSharing: true });
    await expectStatus(call(family, dad, calls.setControl(ola, false)), 204);
    expect(await choiceOf(family, ola)).toMatchObject({ mayKnow: true, withoutSharing: false });
  });

  it("can't say yes from a shared device, only no", async () => {
    const family = await homeFamily();
    // Not Dad: an admin's password alone signs in nobody.
    const { mum } = family;
    const shared = await signInOnSharedDevice(family, mum);
    expectProblem(
      await call(family, shared, calls.setChoice("me", true)),
      403,
      problemTypes.sharedDevice,
    );
    await choose(family, mum);
    await expectStatus(call(family, shared, calls.setChoice("me", false)), 200);
    expect(await choiceOf(family, mum)).toMatchObject({ mayKnow: false, told: null });
  });

  it("hears of a connection that may know from now on, once they said yes", async () => {
    const family = await homeFamily();
    await choose(family, family.dad);
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { connection } = await answered<ConnectionWithToken>(
      call(family, admin, calls.makeConnection("Script", false)),
      201,
    );
    const rename = { name: "Kitchen", abilities: { knowWhoIsHome: true } };
    for (const payload of [rename, { name: "Hall" }]) {
      await expectStatus(
        call(family, admin, {
          method: "PATCH",
          url: `/api/v1/integrations/connections/${connection.id}`,
          payload,
        }),
        200,
      );
    }
    expect(await toldOf(family, family.dad)).toEqual([
      { body: "connectionMayKnowBody", connectionName: "Kitchen" },
    ]);
    expect(await toldOf(family, family.mum)).toEqual([]);
  });
});
