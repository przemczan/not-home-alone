import { describe, expect, it } from "vitest";
import {
  whyNotWorking,
  type NotWorking,
  type OwnWorking,
  type PersonShown,
  type SubjectWorking,
} from "./reminder-working.ts";
import type { Reminder } from "./reminders.ts";
import type { StoredPlace } from "./places.ts";

const shop: StoredPlace = {
  id: "shop",
  name: "Shop",
  latitude: 52,
  longitude: 21,
  radiusM: 150,
  icon: "shopping",
  createdBy: "ola",
  connectionsMayKnow: false,
};
const atTheShop: Pick<Reminder, "status" | "place"> = {
  status: "set",
  place: { kind: "place", placeId: shop.id },
};
const anyShop = { ...atTheShop, place: { kind: "any", icon: "shopping" } } as const;

const readyPhone = { canSend: true, toldToSend: true };
const UNTIL = new Date("2026-12-27T18:00:00Z");

/** On with nobody, and a phone that sends for it. */
function own(given: Partial<OwnWorking> = {}): SubjectWorking {
  return {
    kind: "own",
    own: {
      canSendLocation: true,
      sharing: "off",
      ownLocationUsed: true,
      pausedUntil: null,
      phones: [readyPhone],
      hasSilentApp: false,
      phoneOff: null,
      onSharedDevice: false,
      ...given,
    },
  };
}

function other(given: Partial<PersonShown> = {}): SubjectWorking {
  return { kind: "other", shown: { kind: "sharing" }, locationOff: false, ...given };
}

describe("whyNotWorking", () => {
  it.each<[NotWorking["reason"], SubjectWorking]>([
    ["view-only", own({ canSendLocation: false })],
    ["waiting-for-phone", own({ phones: [{ canSend: true, toldToSend: false }] })],
    ["app-too-old", own({ phones: [], hasSilentApp: true })],
    ["no-android-phone", own({ phones: [{ canSend: false, toldToSend: false }] })],
    ["no-android-phone", own({ phones: [] })],
    ["shared-device", own({ phones: [], onSharedDevice: true })],
    ["phone-location-off", own({ phoneOff: "location-off" })],
    ["phone-permission-missing", own({ sharing: "on", phoneOff: "permission-revoked" })],
    ["person-not-shown", other({ shown: undefined })],
    ["person-not-sharing", other({ shown: { kind: "not-sharing" } })],
    ["person-location-off", other({ locationOff: true })],
  ])("says %s", (reason, subject) => {
    expect(whyNotWorking(atTheShop, [shop], subject)).toEqual({ reason });
  });

  it.each([null, UNTIL])(
    "says until when their own location is paused, if it is",
    (pausedUntil) => {
      const paused = own({ ownLocationUsed: false, pausedUntil });
      expect(whyNotWorking(atTheShop, [shop], paused)).toEqual({
        reason: "own-location-not-used",
        pausedUntil,
      });
    },
  );

  it("says until when a person paused", () => {
    const paused = other({ shown: { kind: "paused", until: UNTIL } });
    expect(whyNotWorking(atTheShop, [shop], paused)).toEqual({
      reason: "person-paused",
      pausedUntil: UNTIL,
    });
  });

  it("says which place is gone", () => {
    expect(whyNotWorking(atTheShop, [], own())).toEqual({ reason: "place-deleted" });
    expect(whyNotWorking(anyShop, [{ ...shop, icon: "home" }], own())).toEqual({
      reason: "no-place-of-the-kind",
    });
  });

  it("says nothing while it can come, with any app while they share, or once it came", () => {
    expect(whyNotWorking(anyShop, [shop], own())).toBeNull();
    expect(whyNotWorking(atTheShop, [shop], other())).toBeNull();
    const sharing = own({
      sharing: "on",
      ownLocationUsed: false,
      phones: [],
      hasSilentApp: true,
    });
    expect(whyNotWorking(atTheShop, [shop], sharing)).toBeNull();
    expect(whyNotWorking({ ...atTheShop, status: "came" }, [], own())).toBeNull();
  });
});
