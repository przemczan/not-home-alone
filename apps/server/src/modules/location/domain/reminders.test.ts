import { describe, expect, it } from "vitest";
import type { StoredPlace } from "./places.ts";
import {
  followReminder,
  followTrack,
  type ReminderProgress,
  type ReminderRule,
} from "./reminders.ts";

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
const market: StoredPlace = { ...shop, id: "market", name: "Market", latitude: 52.1 };
const places = [shop, market];

const NOW = new Date("2026-12-27T12:00:00Z");
const minutesAgo = (minutes: number): Date => new Date(NOW.getTime() - minutes * 60_000);

const AWAY = 51;
const fix = (minutes: number, latitude: number, accuracyM = 10) => ({
  recordedAt: minutesAgo(minutes),
  latitude,
  longitude: 21,
  accuracyM,
});

const atTheShop: ReminderRule = {
  when: "arrive",
  place: { kind: "place", placeId: shop.id },
  repeat: "once",
  setAt: minutesAgo(300),
};
const set: ReminderProgress = { status: "set", lastCameAt: null, notYetToldPlaceId: null };

/** Follows the fixes on a track that was away from every place just after the reminder was set. */
function follow(
  fixes: readonly ReturnType<typeof fix>[],
  given: {
    readonly rule?: Partial<ReminderRule>;
    readonly before?: ReminderProgress;
    readonly inside?: readonly string[];
    readonly previousAt?: Date | null;
    readonly mayRead?: (takenAt: Date) => boolean;
  } = {},
) {
  const previousAt = given.previousAt === undefined ? minutesAgo(299) : given.previousAt;
  const { steps } = followTrack(new Set(given.inside), previousAt, fixes, places);
  const { progress, cameAt } = followReminder(
    { ...atTheShop, ...given.rule },
    given.before ?? set,
    steps,
    { now: NOW, places, mayRead: given.mayRead ?? (() => true) },
  );
  return { progress, cameAt: cameAt?.id ?? null };
}

/** Shared with the reminder's owner only from then on. */
const sharedFrom = (minutes: number) => ({
  mayRead: (takenAt: Date) => takenAt >= minutesAgo(minutes),
});

describe("followReminder", () => {
  it("comes once for a one-time reminder and each time for one that repeats", () => {
    const cameNow = { lastCameAt: NOW, notYetToldPlaceId: null };
    const arrival = [fix(10, shop.latitude)];
    const once = follow(arrival);
    expect(once).toEqual({ progress: { status: "came", ...cameNow }, cameAt: "shop" });
    expect(follow(arrival, { before: once.progress }).cameAt).toBeNull();

    const everyTime = { rule: { repeat: "every-time" } } as const;
    const first = follow(arrival, everyTime);
    expect(first).toEqual({ progress: { status: "set", ...cameNow }, cameAt: "shop" });
    expect(follow(arrival, { ...everyTime, before: first.progress }).cameAt).toBe("shop");
  });

  it("goes by the newest position, so a stop already over when it is uploaded doesn't count", () => {
    const stop = [fix(20, shop.latitude), fix(15, AWAY)];
    expect(follow(stop)).toEqual({ progress: set, cameAt: null });
    expect(follow([...stop, fix(10, shop.latitude)]).cameAt).toBe("shop");
    const out = [fix(20, AWAY), fix(15, shop.latitude)];
    expect(follow(out, { inside: ["shop"], rule: { when: "leave" } }).cameAt).toBeNull();
  });

  it("comes on leaving, and at any place with the icon", () => {
    expect(follow([fix(5, AWAY)], { inside: ["shop"], rule: { when: "leave" } }).cameAt).toBe(
      "shop",
    );
    const any = { place: { kind: "any", icon: "shopping" } } as const;
    expect(follow([fix(5, market.latitude)], { rule: any }).cameAt).toBe("market");
  });

  it("holds a late arrival until a recent position still inside, in a later upload too", () => {
    const late = follow([fix(31, shop.latitude)]);
    expect(late).toEqual({ progress: { ...set, notYetToldPlaceId: "shop" }, cameAt: null });

    const later = { before: late.progress, inside: ["shop"], previousAt: minutesAgo(31) };
    expect(follow([fix(30, shop.latitude)], later).cameAt).toBe("shop");
    expect(follow([fix(5, AWAY)], later)).toEqual({ progress: set, cameAt: null });
    // Too inaccurate to say that they are still there.
    expect(follow([fix(5, shop.latitude, 500)], later).cameAt).toBeNull();
  });

  it("doesn't come for someone who was there before it was set or all along", () => {
    const setNow = { setAt: minutesAgo(10) };
    // Arrived before it was set, though uploaded after.
    expect(follow([fix(15, shop.latitude), fix(5, shop.latitude)], { rule: setNow })).toEqual({
      progress: set,
      cameAt: null,
    });
    // The track's first position, and the first after a gap from before it was set.
    expect(follow([fix(5, shop.latitude)], { previousAt: null }).cameAt).toBeNull();
    const gap = { rule: setNow, previousAt: minutesAgo(41) };
    expect(follow([fix(5, shop.latitude)], gap).cameAt).toBeNull();
    expect(follow([fix(5, shop.latitude)], { ...gap, previousAt: minutesAgo(40) }).cameAt).toBe(
      "shop",
    );
  });

  it("reads neither an arrival nor the position before it from outside the time shared", () => {
    const path = [fix(20, AWAY), fix(10, shop.latitude), fix(5, shop.latitude)];
    expect(follow(path, sharedFrom(20)).cameAt).toBe("shop");
    expect(follow(path, sharedFrom(15)).cameAt).toBeNull();
    expect(follow(path, sharedFrom(6)).cameAt).toBeNull();
  });

  it("drops an arrival not yet told once its place is gone", () => {
    const before = { ...set, notYetToldPlaceId: "deleted" };
    expect(follow([fix(5, AWAY)], { before })).toEqual({ progress: set, cameAt: null });
  });
});
