import { describe, expect, it } from "vitest";
import {
  coverThroughout,
  phoneNotSending,
  stateAtPlace,
  transitionsToTell,
  unknownReason,
  type ConnectionPhone,
  type WhatIsKnown,
} from "./connection-places.ts";
import type { StoredPlace } from "./places.ts";

const now = new Date("2027-03-10T10:00:00.000Z");
const minutesAgo = (minutes: number): Date => new Date(now.getTime() - minutes * 60_000);

function phone(can: boolean, told: boolean): ConnectionPhone {
  return { canSendForConnections: can, toldToSendForConnections: told };
}

function place(id: string, connectionsMayKnow = true): StoredPlace {
  return {
    id,
    name: id,
    latitude: 52,
    longitude: 21,
    radiusM: 150,
    icon: "pin",
    createdBy: "anna",
    connectionsMayKnow,
  };
}

describe("unknownReason", () => {
  const known: WhatIsKnown = {
    isAnyPlaceTicked: true,
    canSend: true,
    isOn: true,
    isSharing: false,
    withoutSharing: true,
    phoneNotSending: null,
    latest: { recordedAt: minutesAgo(5), silentAtRest: null },
    phone: null,
  };

  it.each<[string | null, Partial<WhatIsKnown>]>([
    [null, {}],
    ["no-place-ticked", { isAnyPlaceTicked: false, canSend: false }],
    ["view-only", { canSend: false, withoutSharing: false }],
    ["not-sharing", { withoutSharing: false, phoneNotSending: "no-app" }],
    ["not-sharing", { isOn: false }],
    ["app-too-old", { phoneNotSending: "app-too-old", latest: undefined }],
    [null, { isSharing: true, withoutSharing: false, phoneNotSending: "no-app" }],
    ["location-off", { phone: { state: "location-off", at: now } }],
    ["no-recent-position", { latest: undefined }],
    ["no-recent-position", { latest: { recordedAt: minutesAgo(121), silentAtRest: null } }],
  ])("is %s for %o", (reason, change) => {
    expect(unknownReason({ ...known, ...change }, now)).toBe(reason);
  });
});

describe("phoneNotSending", () => {
  it("names what the member's phones lack, until one was told to send", () => {
    expect(phoneNotSending(0, [])).toBe("no-app");
    expect(phoneNotSending(1, [phone(false, false)])).toBe("app-too-old");
    expect(phoneNotSending(2, [phone(true, false)])).toBe("waiting-for-phone");
    expect(phoneNotSending(2, [phone(false, false), phone(true, true)])).toBeNull();
  });
});

describe("stateAtPlace", () => {
  it("keeps an approximate position apart from not being there", () => {
    const home = place("home");
    const near = { latitude: 52.005, longitude: 21, accuracyM: 2000 };
    expect(stateAtPlace(near, false, home)).toBe("unknown");
    expect(stateAtPlace(near, true, home)).toBe("at");
    expect(stateAtPlace({ ...near, accuracyM: 20 }, false, home)).toBe("not-at");
    expect(stateAtPlace({ ...near, latitude: 53 }, true, home)).toBe("not-at");
  });
});

describe("transitionsToTell", () => {
  const step = { recordedAt: minutesAgo(5), previousAt: minutesAgo(10), arrived: [], left: [] };

  it("tells of ticked places only, leaving before arriving", () => {
    const told = transitionsToTell(
      [{ ...step, arrived: [place("school"), place("secret", false)], left: [place("home")] }],
      now,
    );
    expect(told).toEqual([
      { kind: "left", placeId: "home", at: step.recordedAt },
      { kind: "arrived", placeId: "school", at: step.recordedAt },
    ]);
  });

  it("tells nothing of the first position, or of one over 30 minutes old", () => {
    const arrived = [place("home")];
    const first = { ...step, previousAt: null, arrived };
    const late = { ...step, recordedAt: minutesAgo(31), previousAt: minutesAgo(40), arrived };
    expect(transitionsToTell([late, first], now)).toEqual([]);
  });
});

describe("coverThroughout", () => {
  it("joins intervals that touch, and finds a gap between them", () => {
    const early = { from: minutesAgo(60), to: minutesAgo(30) };
    const touching = { from: minutesAgo(30), to: null };
    const later = { from: minutesAgo(29), to: null };
    expect(coverThroughout([touching, early], minutesAgo(50), now)).toBe(true);
    expect(coverThroughout([early, later], minutesAgo(50), now)).toBe(false);
    expect(coverThroughout([early], minutesAgo(50), now)).toBe(false);
  });
});
