import { randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  EVENTS_PATH,
  LOCATION_MODULE_KEY,
  problemTypes,
  serverMessageSchema,
  type ConnectionWithToken,
  type HomeOrAwayChoice,
  type Place,
  type ServerMessage,
  type UploadedPosition,
  type WhoIsHome,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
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

const homeEvents = [
  "location.member-got-home",
  "location.member-left-home",
  "location.everyone-out",
  "location.someone-home",
];

interface HomeFamily extends LocationFamily {
  /** A Parent and admin, who shares with Mum. */
  readonly dad: SignedInTestMember;
  /** A Parent, who shares with Dad. */
  readonly mum: SignedInTestMember;
  /** A Child without control, who shares with both Parents. */
  readonly ola: SignedInTestMember;
  /** The members' apps, which send their positions. */
  readonly apps: ReadonlyMap<SignedInTestMember, Sender>;
  /** The place marked as Home. */
  readonly home: Place;
  /** A connection with "Know who is home". */
  readonly homeAssistant: Sender;
}

const calls = {
  whoIsHome: (): Call => ({ method: "GET", url: "/api/v1/integrations/home-or-away" }),
  choice: (of: string): Call => ({ method: "GET", url: `/api/v1/location/home-or-away/${of}` }),
  setChoice: (of: string, connectionsMayKnow: boolean): Call => ({
    method: "PUT",
    url: `/api/v1/location/home-or-away/${of}`,
    payload: { connectionsMayKnow },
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
  addPlace: (name: string): Call => ({
    method: "POST",
    url: "/api/v1/location/places",
    payload: { name, ...HOME },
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
  markHome: (placeId: string): Call => ({
    method: "PUT",
    url: `/api/v1/location/places/${placeId}/home`,
  }),
  unmarkHome: (placeId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/location/places/${placeId}/home`,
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
  const place = await answered<Place>(call(family, dad, calls.addPlace("Flat")), 201);
  const home = await answered<Place>(call(family, dad, calls.markHome(place.id)));
  family.clock.set(NOW);
  const apps = new Map<SignedInTestMember, Sender>();
  for (const member of [dad, mum, ola]) {
    apps.set(member, { bearer: await family.signInApp(member) });
  }
  return { ...family, dad, mum, ola, apps, home, homeAssistant: { bearer: token } };
}

/** The member's phone sends where they were, `minutesAgo` before the clock's now. */
async function isAt(
  family: HomeFamily,
  member: SignedInTestMember,
  where: typeof HOME,
  { minutesAgo = 0, accuracyM = 12 } = {},
): Promise<void> {
  const position: UploadedPosition = {
    id: randomUUID(),
    recordedAt: new Date(family.clock.now().getTime() - minutesAgo * MINUTE_MS).toISOString(),
    ...where,
    accuracyM,
    mode: "still",
    batteryPercent: 80,
  };
  const app = family.apps.get(member);
  if (app === undefined) throw new Error("The member has no app.");
  await expectStatus(
    call(family, app, {
      method: "POST",
      url: "/api/v1/location/positions",
      payload: { positions: [position] },
    }),
    200,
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

async function whoIsHome(family: HomeFamily): Promise<WhoIsHome> {
  return answered<WhoIsHome>(call(family, family.homeAssistant, calls.whoIsHome()));
}

/** What connections were sent since the last call, and whom each event is about. */
function heard(family: HomeFamily): (Pick<Published, "event"> & { about: readonly string[] })[] {
  return family.published
    .splice(0)
    .flatMap(({ event, options }) =>
      homeEvents.includes(event.type)
        ? [{ event, about: options.audience.kind === "home-or-away" ? options.audience.about : [] }]
        : [],
    );
}

/** The types of the events {@link heard}. */
function types(family: HomeFamily): string[] {
  return heard(family).map(({ event }) => event.type);
}

/** The bodies of the member's home or away notifications, newest first. */
async function toldOf(family: HomeFamily, member: SignedInTestMember): Promise<object[]> {
  return (await locationNotificationsOf(family, member))
    .filter(({ type }) => type === "location.home-or-away")
    .map(({ bodyKey, params }) => ({ body: bodyKey?.split(".").at(-1), ...params }));
}

describe("who is home, as a connection reads it", () => {
  it("never holds a member who hasn't chosen to share it, in any answer or event", async () => {
    const family = await homeFamily();
    const { dad, ola } = family;
    expect(await answered(call(family, dad, calls.choice("me")))).toMatchObject({
      connectionsMayKnow: false,
      state: null,
    });
    await isAt(family, ola, HOME);
    await isAt(family, dad, HOME);
    later(family, 5);
    await isAt(family, dad, WORK);
    expect(heard(family)).toEqual([]);
    expect(await whoIsHome(family)).toEqual({ members: [], everyoneOut: false });

    await choose(family, dad);
    later(family, 5);
    await isAt(family, dad, HOME);
    later(family, 5);
    await isAt(family, dad, WORK);

    // Ola is home all along, and nothing says so or that there is anyone else.
    const about = [dad.member.id];
    expect(heard(family)).toEqual([
      { event: { type: "location.member-got-home", memberId: dad.member.id }, about },
      { event: { type: "location.someone-home", memberId: dad.member.id }, about },
      { event: { type: "location.member-left-home", memberId: dad.member.id }, about },
      { event: { type: "location.everyone-out" }, about },
    ]);
    expect(await whoIsHome(family)).toEqual({
      members: [{ memberId: dad.member.id, state: "away" }],
      everyoneOut: true,
    });
  });

  it("needs the connection's ability", async () => {
    const family = await homeFamily();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const { token } = await answered<ConnectionWithToken>(
      call(family, admin, calls.makeConnection("Script", false)),
      201,
    );
    expectProblem(
      await call(family, { bearer: token }, calls.whoIsHome()),
      403,
      problemTypes.connectionAbilityNeeded,
    );
  });

  it("is unknown for everyone who shares it while Location is off", async () => {
    const family = await homeFamily();
    await choose(family, family.dad);
    await isAt(family, family.dad, WORK);
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await expectStatus(
      call(family, admin, {
        method: "PUT",
        url: `/api/v1/modules/${LOCATION_MODULE_KEY}/switch`,
        payload: { on: false },
      }),
      200,
    );
    expect(await whoIsHome(family)).toEqual({
      members: [{ memberId: family.dad.member.id, state: "unknown" }],
      everyoneOut: false,
    });
  });
});

describe("the home events", () => {
  it("tell of the last one out and the first one back only", async () => {
    const family = await homeFamily();
    const { dad, mum } = family;
    for (const member of [dad, mum]) {
      await choose(family, member);
      await isAt(family, member, HOME);
    }
    heard(family);

    const moves = [
      { who: dad, where: WORK, told: ["location.member-left-home"] },
      { who: mum, where: WORK, told: ["location.member-left-home", "location.everyone-out"] },
      { who: dad, where: HOME, told: ["location.member-got-home", "location.someone-home"] },
      { who: mum, where: HOME, told: ["location.member-got-home"] },
    ];
    for (const { who, where, told } of moves) {
      later(family, 5);
      await isAt(family, who, where);
      expect(types(family)).toEqual(told);
    }
  });

  it("say nothing of a position over 30 minutes old, though the state follows it", async () => {
    const family = await homeFamily();
    await choose(family, family.dad);
    await isAt(family, family.dad, WORK, { minutesAgo: 60 });
    await isAt(family, family.dad, HOME, { minutesAgo: 31 });
    expect(heard(family)).toEqual([]);
    expect((await whoIsHome(family)).members).toEqual([
      { memberId: family.dad.member.id, state: "home" },
    ]);
  });

  it("don't say everyone is out while one who shares it is unknown", async () => {
    const family = await homeFamily();
    await choose(family, family.dad);
    await chooseForOla(family);
    await isAt(family, family.dad, HOME);
    later(family, 5);
    await isAt(family, family.dad, WORK);
    expect(types(family)).not.toContain("location.everyone-out");
    expect((await whoIsHome(family)).everyoneOut).toBe(false);
  });

  it("don't say everyone is out while an approximate position may be home", async () => {
    const family = await homeFamily();
    const { dad, mum } = family;
    await choose(family, dad);
    await choose(family, mum);
    await isAt(family, mum, HOME, { accuracyM: 2000 });
    await isAt(family, dad, HOME);
    later(family, 5);
    await isAt(family, dad, WORK);
    expect(types(family)).not.toContain("location.everyone-out");
    expect(await answered(call(family, mum, calls.choice("me")))).toMatchObject({
      state: "unknown",
      unknownBecause: "position-not-precise",
    });

    await isAt(family, mum, WORK, { accuracyM: 2000 });
    expect((await whoIsHome(family)).everyoneOut).toBe(true);
  });

  it("don't call a member home once an approximate position is far from it", async () => {
    const family = await homeFamily();
    await choose(family, family.dad);
    await isAt(family, family.dad, HOME);
    later(family, 5);
    await isAt(family, family.dad, HOME, { accuracyM: 2000 });
    expect((await whoIsHome(family)).everyoneOut).toBe(false);
    later(family, 5);
    await isAt(family, family.dad, { latitude: 50.06, longitude: 19.94 }, { accuracyM: 2000 });
    expect((await whoIsHome(family)).everyoneOut).toBe(true);
  });

  it("never come from a position sent for the member's own reminders alone", async () => {
    const family = await homeFamily();
    const { dad, mum, home } = family;
    for (const member of [dad, mum]) await choose(family, member);
    await isAt(family, dad, HOME);
    await isAt(family, mum, WORK);
    await expectStatus(call(family, dad, calls.useOwnLocation()), 200);
    await expectStatus(call(family, dad, calls.remindOnLeaving(dad, home.id)), 201);
    await expectStatus(call(family, dad, calls.shareWith(mum, { stopped: true })), 200);
    later(family, 1);
    await isAt(family, dad, HOME);
    family.published.splice(0);

    later(family, 5);
    await isAt(family, dad, WORK);
    // Webhooks and connections are told only what is published, and this is for Dad alone.
    expect(family.published.splice(0)).toEqual([
      {
        event: { type: "location.reminders-changed" },
        options: { audience: { kind: "members", memberIds: [dad.member.id] } },
      },
    ]);
    expect(await locationNotificationsOf(family, dad)).toContainEqual(
      expect.objectContaining({ type: "location.reminder" }),
    );

    // Sharing again, he is where the family last saw him, not where his own reminders did.
    await expectStatus(call(family, dad, calls.shareWith(mum)), 200);
    expect((await whoIsHome(family)).members).toContainEqual({
      memberId: dad.member.id,
      state: "home",
    });
  });

  it("don't tell of a member who is paused when a position from before it comes late", async () => {
    const family = await homeFamily();
    const { dad, mum } = family;
    for (const member of [dad, mum]) await choose(family, member);
    await isAt(family, dad, HOME);
    await isAt(family, mum, WORK);
    later(family, 10);
    const pausedUntil = new Date(family.clock.now().getTime() + 60 * MINUTE_MS).toISOString();
    await expectStatus(call(family, dad, calls.shareWith(mum, { pausedUntil })), 200);
    heard(family);

    later(family, 5);
    await isAt(family, dad, WORK, { minutesAgo: 10 });
    expect(heard(family)).toEqual([]);
    expect((await whoIsHome(family)).everyoneOut).toBe(false);

    // It was stored all the same, so the state follows it once he shares again.
    await expectStatus(call(family, dad, calls.shareWith(mum)), 200);
    expect((await whoIsHome(family)).members).toContainEqual({
      memberId: dad.member.id,
      state: "away",
    });
  });

  it("aren't sent after a reconnect once the position is over 30 minutes old", async () => {
    const family = await homeFamily();
    await choose(family, family.dad);
    await family.app.listen({ host: "127.0.0.1", port: 0 });
    const first = await subscribed(family);
    await isAt(family, family.dad, HOME, { minutesAgo: 20 });
    later(family, 10);
    expect((await subscribed(family, first)).events).toHaveLength(1);
    later(family, 1);
    expect(await subscribed(family, first)).toMatchObject({ catchUp: "replayed", events: [] });
  });

  it("don't call someone the first one back when they were unknown before", async () => {
    const family = await homeFamily();
    await choose(family, family.dad);
    await isAt(family, family.dad, WORK);
    later(family, 121);
    await isAt(family, family.dad, HOME);
    expect(types(family)).toEqual(["location.member-got-home"]);
  });

  it("stop at once for a member who turned it off, one missed before included", async () => {
    const family = await homeFamily();
    const { dad, mum, app } = family;
    for (const member of [dad, mum]) {
      await choose(family, member);
      await isAt(family, member, HOME);
    }
    await app.listen({ host: "127.0.0.1", port: 0 });
    const first = await subscribed(family);
    expect(first.catchUp).toBe("none");
    later(family, 5);
    await isAt(family, dad, WORK);
    const beforeOff = await subscribed(family, first);
    expect(beforeOff.events).toEqual([
      expect.objectContaining({ type: "location.member-left-home", memberId: dad.member.id }),
    ]);

    await choose(family, dad, false);

    expect((await whoIsHome(family)).members).toEqual([{ memberId: mum.member.id, state: "home" }]);
    expect(await subscribed(family, first)).toMatchObject({ catchUp: "replayed", events: [] });
    later(family, 5);
    await isAt(family, dad, HOME);
    await isAt(family, mum, WORK);
    const { events } = await subscribed(family, first);
    expect(events.map(({ type }) => type)).toEqual([
      "location.member-left-home",
      "location.everyone-out",
    ]);
    expect(JSON.stringify(events)).not.toContain(dad.member.id);
  });
});

type Subscribed = Extract<ServerMessage, { type: "subscribed" }>;
type LiveEvent = Extract<ServerMessage, { type: "event" }>["event"];

/** Home Assistant connects, subscribes to the home events and gets what it missed since `from`. */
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
  socket.send(JSON.stringify({ type: "subscribe", events: homeEvents, ...(resume && { resume }) }));
  // The second answer comes after everything the first one replays.
  socket.send(JSON.stringify({ type: "subscribe", events: homeEvents }));
  const answers = (): Subscribed[] => messages.filter((message) => message.type === "subscribed");
  while (answers().length < 2) await once(socket, "message");
  socket.close();
  await once(socket, "close");
  const [answer] = answers();
  if (answer === undefined) throw new Error("The socket didn't answer.");
  const events = messages.flatMap((message) => (message.type === "event" ? [message.event] : []));
  return { ...answer, events };
}

describe("who chooses", () => {
  it("is a Parent for a Child without control, who reads it and is told when it changes", async () => {
    const family = await homeFamily();
    const { dad, mum, ola } = family;
    const olaId = ola.member.id;

    expectProblem(
      await call(family, ola, calls.setChoice("me", true)),
      403,
      problemTypes.childWithoutControl,
    );
    for (const request of [calls.choice(mum.member.id), calls.setChoice(mum.member.id, true)]) {
      expectProblem(await call(family, dad, request), 403, problemTypes.forbidden);
    }
    expectProblem(
      await call(family, ola, calls.setChoice(olaId, true)),
      403,
      problemTypes.forbidden,
    );

    await chooseForOla(family);
    await chooseForOla(family);
    expect(await answered<HomeOrAwayChoice>(call(family, ola, calls.choice("me")))).toMatchObject({
      connectionsMayKnow: true,
      decidedBy: "parent",
      state: "unknown",
      unknownBecause: "no-recent-position",
      connections: [{ name: "Home Assistant" }],
    });
    later(family, 1);
    await chooseForOla(family, false);
    expect(await toldOf(family, ola)).toEqual([
      { body: "turnedOffBody", parentName: "Dad" },
      { body: "turnedOnBody", parentName: "Dad" },
    ]);
  });

  it("passes with control, the choice staying as it was; whoever decides now is told while it is on", async () => {
    const family = await homeFamily();
    const { dad, mum, ola } = family;
    await expectStatus(call(family, dad, calls.setControl(ola, true)), 204);
    expect(await toldOf(family, ola)).toEqual([]);

    expectProblem(
      await call(family, dad, calls.setChoice(ola.member.id, true)),
      403,
      problemTypes.forbidden,
    );
    await choose(family, ola);
    await expectStatus(call(family, dad, calls.setControl(ola, false)), 204);
    for (const parent of [dad, mum]) {
      expect(await toldOf(family, parent)).toEqual([
        { body: "parentsDecideBody", childName: "Ola" },
      ]);
    }
    expect(await answered(call(family, dad, calls.choice(ola.member.id)))).toMatchObject({
      connectionsMayKnow: true,
      decidedBy: "parent",
    });

    await expectStatus(call(family, dad, calls.setControl(ola, true)), 204);
    expect(await toldOf(family, ola)).toEqual([{ body: "childDecidesBody", parentName: "Dad" }]);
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

describe("the family's Home", () => {
  it("is one place at most, which only a Parent marks", async () => {
    const family = await homeFamily();
    const { dad, ola, home } = family;
    const cabin = await answered<Place>(call(family, dad, calls.addPlace("Cabin")), 201);
    for (const request of [calls.markHome(cabin.id), calls.unmarkHome(home.id)]) {
      expectProblem(await call(family, ola, request), 403, problemTypes.forbidden);
    }
    await expectStatus(call(family, dad, calls.markHome(cabin.id)), 200);
    const { places } = await answered<{ places: Place[] }>(
      call(family, ola, { method: "GET", url: "/api/v1/location/places" }),
    );
    expect(places.map(({ name, isHome }) => [name, isHome])).toEqual([
      ["Cabin", true],
      ["Flat", false],
    ]);
    expectProblem(
      await call(family, dad, calls.markHome(randomUUID())),
      404,
      problemTypes.notFound,
    );
  });

  it("changing tells the others who share it, and sends connections nothing", async () => {
    const family = await homeFamily();
    const { dad, mum, ola, home } = family;
    await choose(family, dad);
    await choose(family, mum);
    await isAt(family, mum, HOME);
    heard(family);

    await expectStatus(call(family, dad, calls.changePlace(home.id, { name: "House" })), 200);
    await expectStatus(call(family, dad, calls.changePlace(home.id, WORK)), 200);
    expect((await whoIsHome(family)).members).toContainEqual({
      memberId: mum.member.id,
      state: "away",
    });
    later(family, 1);
    await expectStatus(call(family, dad, calls.unmarkHome(home.id)), 200);
    later(family, 1);
    await expectStatus(call(family, dad, calls.markHome(home.id)), 200);
    later(family, 1);
    await expectStatus(call(family, dad, calls.deletePlace(home.id)), 204);

    const what = { memberName: "Dad", placeName: "House" };
    expect(await toldOf(family, mum)).toEqual([
      { body: "homeDeletedBody", ...what },
      { body: "homeMarkedBody", ...what },
      { body: "homeUnmarkedBody", ...what },
      { body: "homeMovedBody", ...what },
    ]);
    for (const member of [dad, ola]) expect(await toldOf(family, member)).toEqual([]);
    expect(heard(family)).toEqual([]);
    expect(await whoIsHome(family)).toMatchObject({ everyoneOut: false });
  });
});
