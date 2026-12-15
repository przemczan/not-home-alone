import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import {
  DEFAULT_SESSION_LIFETIMES,
  endsAt,
  hasEnded,
  needsLastUsedUpdate,
  recentSignInUntil,
  type Session,
  type SessionLifetimes,
} from "./session.ts";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function sessionAt(clock: FakeClock, sharedDevice = false): Session {
  const now = clock.now();
  return {
    id: "session",
    familyId: "family",
    memberId: "member",
    tokenHash: new Uint8Array(32),
    createdAt: now,
    lastUsedAt: now,
    recentSignInAt: now,
    sharedDevice,
    client: "browser",
    userAgent: null,
    ip: null,
  };
}

const lifetimes = DEFAULT_SESSION_LIFETIMES;

describe("session lifetimes on a member's own device", () => {
  it("ends 30 days after its last use", () => {
    const clock = new FakeClock();
    const session = sessionAt(clock);
    clock.advance({ days: 30, ms: -1 });
    expect(hasEnded(session, lifetimes, clock.now())).toBe(false);
    clock.advance({ ms: 1 });
    expect(hasEnded(session, lifetimes, clock.now())).toBe(true);
  });

  it("lasts while used, but ends 180 days after sign-in however often it is used", () => {
    const clock = new FakeClock();
    let session = sessionAt(clock);
    for (let day = 20; day < 180; day += 20) {
      clock.advance({ days: 20 });
      expect(hasEnded(session, lifetimes, clock.now())).toBe(false);
      session = { ...session, lastUsedAt: clock.now() };
    }
    clock.set(new Date(session.createdAt.getTime() + 180 * DAY_MS - 1));
    expect(hasEnded(session, lifetimes, clock.now())).toBe(false);
    clock.advance({ ms: 1 });
    expect(hasEnded(session, lifetimes, clock.now())).toBe(true);
  });
});

describe("session lifetimes on a shared device", () => {
  it("ends 1 hour after its last use", () => {
    const clock = new FakeClock();
    const session = sessionAt(clock, true);
    clock.advance({ minutes: 60, ms: -1 });
    expect(hasEnded(session, lifetimes, clock.now())).toBe(false);
    clock.advance({ ms: 1 });
    expect(hasEnded(session, lifetimes, clock.now())).toBe(true);
  });

  it("lasts while used, but ends 12 hours after sign-in however often it is used", () => {
    const clock = new FakeClock();
    let session = sessionAt(clock, true);
    for (let minutes = 50; minutes < 12 * 60; minutes += 50) {
      clock.advance({ minutes: 50 });
      expect(hasEnded(session, lifetimes, clock.now())).toBe(false);
      session = { ...session, lastUsedAt: clock.now() };
    }
    clock.set(new Date(session.createdAt.getTime() + 12 * HOUR_MS - 1));
    expect(hasEnded(session, lifetimes, clock.now())).toBe(false);
    clock.advance({ ms: 1 });
    expect(hasEnded(session, lifetimes, clock.now())).toBe(true);
  });
});

describe("changed session lifetimes", () => {
  const shorter: SessionLifetimes = {
    own: { idleMs: 2 * DAY_MS, maxMs: 10 * DAY_MS },
    shared: { idleMs: 15 * 60 * 1000, maxMs: 2 * HOUR_MS },
  };

  it("apply to a session signed in before the change", () => {
    const clock = new FakeClock();
    const own = sessionAt(clock);
    const shared = sessionAt(clock, true);
    clock.advance({ minutes: 15 });
    expect(hasEnded(shared, lifetimes, clock.now())).toBe(false);
    expect(hasEnded(shared, shorter, clock.now())).toBe(true);
    clock.advance({ days: 2 });
    expect(hasEnded(own, lifetimes, clock.now())).toBe(false);
    expect(hasEnded(own, shorter, clock.now())).toBe(true);
  });

  it("answer the earlier of the two limits as the end", () => {
    const clock = new FakeClock();
    const session = sessionAt(clock);
    expect(endsAt(session, shorter).getTime() - clock.now().getTime()).toBe(2 * DAY_MS);
    const usedLate = { ...session, lastUsedAt: new Date(clock.now().getTime() + 9 * DAY_MS) };
    expect(endsAt(usedLate, shorter).getTime() - clock.now().getTime()).toBe(10 * DAY_MS);
  });
});

describe("sessions", () => {
  it("count a sign-in as recent for 10 minutes", () => {
    const clock = new FakeClock();
    const session = sessionAt(clock);
    expect(recentSignInUntil(session).getTime() - clock.now().getTime()).toBe(10 * 60 * 1000);
  });

  it("move the last use at most once a minute", () => {
    const clock = new FakeClock();
    const session = sessionAt(clock);
    clock.advance({ ms: 59_999 });
    expect(needsLastUsedUpdate(session, clock.now())).toBe(false);
    clock.advance({ ms: 1 });
    expect(needsLastUsedUpdate(session, clock.now())).toBe(true);
  });
});
