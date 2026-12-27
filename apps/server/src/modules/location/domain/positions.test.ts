import { describe, expect, it } from "vitest";
import {
  historyStart,
  locationOffAt,
  locationOffReason,
  newestOf,
  refusalOf,
  type Position,
} from "./positions.ts";

const now = new Date("2026-12-19T12:00:00.000Z");
const minutes = (count: number): Date => new Date(now.getTime() + count * 60 * 1000);
const days = (count: number): Date => minutes(count * 24 * 60);

function fix(recordedAt: Date, coordinates: Partial<Position> = {}): Position {
  return {
    id: recordedAt.toISOString(),
    memberId: "ola",
    recordedAt,
    receivedAt: now,
    latitude: 52.23,
    longitude: 21.01,
    accuracyM: 12,
    mode: "moving",
    moving: true,
    silentAtRest: null,
    batteryPercent: 80,
    ...coordinates,
  };
}

describe("refusing a position", () => {
  it("stores one in range, taken within the history", () => {
    expect(refusalOf(fix(minutes(-10)), now, 7)).toBeNull();
    expect(refusalOf(fix(now, { latitude: -90, longitude: 180 }), now, 7)).toBeNull();
  });

  it("refuses a coordinate out of range, latitude first", () => {
    expect(refusalOf(fix(now, { latitude: 90.1, longitude: 200 }), now, 7)).toBe(
      "latitude-out-of-range",
    );
    expect(refusalOf(fix(now, { longitude: -180.5 }), now, 7)).toBe("longitude-out-of-range");
    expect(refusalOf(fix(now, { latitude: Number.NaN }), now, 7)).toBe("latitude-out-of-range");
  });

  it("allows a phone clock up to 5 minutes fast, and no more", () => {
    expect(refusalOf(fix(minutes(5)), now, 7)).toBeNull();
    expect(refusalOf(fix(minutes(6)), now, 7)).toBe("from-the-future");
  });

  it("refuses one older than a history of 1 day or more, never with none kept", () => {
    expect(refusalOf(fix(days(-7)), now, 7)).toBeNull();
    expect(refusalOf(fix(minutes(-7 * 24 * 60 - 1)), now, 7)).toBe("too-old");
    expect(refusalOf(fix(days(-2)), now, 1)).toBe("too-old");
    expect(refusalOf(fix(days(-30)), now, 0)).toBeNull();
  });
});

describe("the history", () => {
  it("starts the setting's days ago, now with none kept", () => {
    expect(historyStart(now, 7)).toEqual(days(-7));
    expect(historyStart(now, 0)).toEqual(now);
  });

  it("finds the newest of a batch whatever its order", () => {
    const batch = [fix(minutes(-5)), fix(minutes(-1)), fix(minutes(-3))];
    expect(newestOf(batch)?.recordedAt).toEqual(minutes(-1));
    expect(newestOf([])).toBeUndefined();
  });
});

describe("location off", () => {
  it("isn't off with a recent position and nothing reported", () => {
    expect(locationOffReason(fix(minutes(-119)), null, now)).toBeNull();
    expect(locationOffReason(undefined, null, now)).toBeNull();
  });

  it("is off 2 hours after the newest position", () => {
    expect(locationOffReason(fix(minutes(-120)), null, now)).toBe("no-position");
    expect(locationOffAt(fix(minutes(-30)))).toEqual(minutes(90));
  });

  it("is off only 24 hours after the position of a phone that stays silent at rest", () => {
    const silent = { silentAtRest: true };
    expect(locationOffReason(fix(minutes(-120), silent), null, now)).toBeNull();
    expect(locationOffReason(fix(minutes(-24 * 60), silent), null, now)).toBe("no-position");
    expect(locationOffAt(fix(now, silent))).toEqual(minutes(24 * 60));
  });

  it("is off as the phone reported, until a newer position arrives", () => {
    const reported = { state: "permission-revoked" as const, at: minutes(-10) };
    expect(locationOffReason(fix(minutes(-20)), reported, now)).toBe("permission-revoked");
    expect(locationOffReason(undefined, reported, now)).toBe("permission-revoked");
    expect(locationOffReason(fix(minutes(-5)), reported, now)).toBeNull();
  });

  it("isn't off for a phone that reports it is fine", () => {
    expect(locationOffReason(fix(minutes(-20)), { state: "ok", at: minutes(-10) }, now)).toBeNull();
  });
});
