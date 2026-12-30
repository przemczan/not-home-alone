import { randomUUID } from "node:crypto";
import {
  ownLocationChangedEvent,
  problemTypes,
  type ChangeLocationSwitch,
  type ConnectionsChoice,
  type LocationMember,
  type LocationSharing,
  type TemporaryShare,
} from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import type { SignedInTestMember } from "../../../../../test/support/members.ts";
import {
  answered,
  call,
  closeLocationFamilies,
  expectProblem,
  locationFamily,
  signInOnSharedDevice,
  type Call,
  type LocationFamily,
  type Sender,
} from "./location-routes.fixtures.ts";

afterEach(closeLocationFamilies);

const HOUR_MS = 60 * 60 * 1000;

interface SwitchFamily extends LocationFamily {
  readonly mum: SignedInTestMember;
  readonly dad: SignedInTestMember;
}

async function switchFamily(): Promise<SwitchFamily> {
  const family = await locationFamily();
  const mum = await family.makeSignedInMember({ role: "parent", displayName: "Mum" });
  const dad = await family.makeSignedInMember({ role: "parent", displayName: "Dad" });
  return { ...family, mum, dad };
}

const to = (payload: ChangeLocationSwitch): Call => ({
  method: "PUT",
  url: "/api/v1/location/switch",
  payload,
});

const get = (path: string): Call => ({ method: "GET", url: `/api/v1/location/${path}` });

function turn(family: LocationFamily, member: Sender, change: ChangeLocationSwitch) {
  return answered<LocationSharing>(call(family, member, to(change)));
}

function onWith(...members: readonly SignedInTestMember[]): ChangeLocationSwitch {
  return { to: "on", shareWith: members.map(({ member }) => member.id), temporaryShareIds: [] };
}

function inAnHour(family: LocationFamily): string {
  return new Date(family.clock.now().getTime() + HOUR_MS).toISOString();
}

async function shareForAWhile(
  family: SwitchFamily,
  until: string | null = null,
): Promise<TemporaryShare> {
  return answered<TemporaryShare>(
    call(family, family.mum, {
      method: "POST",
      url: "/api/v1/location/temporary-shares",
      payload: { memberIds: [family.dad.member.id], until },
    }),
    201,
  );
}

async function ownStateOf(family: LocationFamily, member: Sender) {
  const { members } = await answered<{ members: LocationMember[] }>(
    call(family, member, get("members")),
  );
  const { state, location } = members.find(({ isYou }) => isYou) ?? {};
  return { state, location };
}

describe("the location switch", () => {
  it("turns on for exactly the people, shares and connections named, and tells only the member", async () => {
    const family = await switchFamily();
    const { mum, dad } = family;
    const [kept, ended] = [await shareForAWhile(family), await shareForAWhile(family)];
    family.published.length = 0;

    const now = await turn(family, mum, {
      to: "on",
      shareWith: [dad.member.id],
      temporaryShareIds: [kept.id, randomUUID()],
      mayKnow: true,
    });

    expect(now).toMatchObject({ location: "on", stopped: false, shareWith: [dad.member.id] });
    expect(now.temporaryShares.map(({ id }) => id)).toEqual([kept.id]);
    expect(now.temporaryShares.map(({ id }) => id)).not.toContain(ended.id);
    expect(
      await answered<ConnectionsChoice>(call(family, mum, get("connections/me"))),
    ).toMatchObject({ mayKnow: true, whileNobodySees: true, withoutSharing: true });
    expect(
      family.published.filter(({ event }) => event.type === ownLocationChangedEvent.type),
    ).toHaveLength(1);
  });

  it("is on with nobody, whom the map shows as not sharing", async () => {
    const family = await switchFamily();
    expect(await turn(family, family.mum, onWith())).toMatchObject({ location: "on" });
    expect(await ownStateOf(family, family.mum)).toEqual({ state: "not-sharing", location: "on" });
  });

  it("keeps who sees the member through a pause, which ends by itself, and Off", async () => {
    const family = await switchFamily();
    const { mum, dad } = family;
    await turn(family, mum, onWith(dad));
    const until = inAnHour(family);
    const chosen = { shareWith: [dad.member.id] };

    expect(await turn(family, mum, { to: "paused", until })).toMatchObject({
      ...chosen,
      location: "paused",
      pausedUntil: until,
    });
    family.clock.set(new Date(until));
    expect(await ownStateOf(family, mum)).toEqual({ state: "sharing", location: "on" });
    expect(await turn(family, mum, { to: "off" })).toMatchObject({
      ...chosen,
      location: "off",
      stopped: true,
    });
  });

  it("refuses a pause that has ended, and someone who can't be named, changing nothing", async () => {
    const family = await switchFamily();
    const { mum } = family;
    await turn(family, mum, { to: "off" });
    const passed = family.clock.now().toISOString();
    expectProblem(
      await call(family, mum, to({ to: "paused", until: passed })),
      400,
      problemTypes.validationFailed,
    );
    expectProblem(
      await call(
        family,
        mum,
        to({ to: "on", shareWith: [randomUUID()], temporaryShareIds: [], mayKnow: true }),
      ),
      422,
      problemTypes.locationMemberNotAllowed,
    );
    expect(await ownStateOf(family, mum)).toEqual({ state: "not-sharing", location: "off" });
  });

  it("goes on for a share for a while started while Off, and off again with it", async () => {
    const family = await switchFamily();
    const { mum } = family;
    const until = inAnHour(family);
    await shareForAWhile(family, until);
    expect(await ownStateOf(family, mum)).toEqual({ state: "sharing", location: "on" });

    family.clock.set(new Date(until));
    expect(await ownStateOf(family, mum)).toEqual({ state: "not-sharing", location: "off" });
    const { id } = await shareForAWhile(family);
    expect(await ownStateOf(family, mum)).toEqual({ state: "sharing", location: "on" });
    await call(family, mum, { method: "DELETE", url: `/api/v1/location/temporary-shares/${id}` });
    expect(await answered(call(family, mum, get("sharing")))).toMatchObject({
      location: "off",
      stopped: true,
    });
  });

  it("is off, not paused, once the share it was on for ends in a pause", async () => {
    const family = await switchFamily();
    const { mum } = family;
    const until = inAnHour(family);
    await shareForAWhile(family, until);
    const pauseEnd = new Date(Date.parse(until) + HOUR_MS).toISOString();
    expect(await turn(family, mum, { to: "paused", until: pauseEnd })).toMatchObject({
      location: "paused",
      pausedUntil: pauseEnd,
    });

    for (const now of [until, pauseEnd]) {
      family.clock.set(new Date(now));
      expect(await answered(call(family, mum, get("sharing")))).toMatchObject({
        location: "off",
        pausedUntil: null,
        stopped: true,
      });
    }
  });

  it("is turned on by an older app once the shares it was on for have ended", async () => {
    const family = await switchFamily();
    const { mum } = family;
    const until = inAnHour(family);
    await shareForAWhile(family, until);
    family.clock.set(new Date(until));

    const payload = { shareWith: [], pausedUntil: null, stopped: false, checkInRecipients: [] };
    await answered(call(family, mum, { method: "PUT", url: "/api/v1/location/sharing", payload }));
    expect(await ownStateOf(family, mum)).toEqual({ state: "not-sharing", location: "on" });
  });

  it("stays off for a share for a while that would show the member to those chosen too", async () => {
    const family = await switchFamily();
    const { mum, dad } = family;
    await turn(family, mum, onWith(dad));
    await turn(family, mum, { to: "off" });
    await shareForAWhile(family);
    expect(await ownStateOf(family, mum)).toEqual({ state: "not-sharing", location: "off" });
  });

  it("goes off or pauses on a shared device, but never on, or on sooner", async () => {
    const family = await switchFamily();
    const { mum } = family;
    await turn(family, mum, onWith());
    const shared = await signInOnSharedDevice(family, mum);
    const until = inAnHour(family);
    const sooner = new Date(new Date(until).getTime() - HOUR_MS / 2).toISOString();
    const refused = async (change: ChangeLocationSwitch) => {
      expectProblem(await call(family, shared, to(change)), 403, problemTypes.sharedDevice);
    };

    await turn(family, shared, { to: "paused", until });
    await refused({ to: "paused", until: sooner });
    await refused(onWith());
    await turn(family, shared, { to: "off" });
    await refused({ to: "paused", until });
  });

  it("isn't there for a Child without control, who is always on", async () => {
    const family = await switchFamily();
    const child = await family.makeSignedInMember({ role: "child", displayName: "Ola" });
    expectProblem(
      await call(family, child, to({ to: "off" })),
      403,
      problemTypes.childWithoutControl,
    );
    expect(await answered(call(family, child, get("sharing")))).toMatchObject({
      location: "on",
      stopped: false,
      pausedUntil: null,
    });
  });
});
