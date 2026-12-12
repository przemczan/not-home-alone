import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import { hasEnded, needsLastUsedUpdate, recentSignInUntil, type Session } from "./session.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

function sessionAt(clock: FakeClock): Session {
  const now = clock.now();
  return {
    id: "session",
    familyId: "family",
    memberId: "member",
    tokenHash: new Uint8Array(32),
    createdAt: now,
    lastUsedAt: now,
    recentSignInAt: now,
  };
}

describe("session lifetimes", () => {
  it("ends 30 days after its last use", () => {
    const clock = new FakeClock();
    const session = sessionAt(clock);
    clock.advance({ days: 30, ms: -1 });
    expect(hasEnded(session, clock.now())).toBe(false);
    clock.advance({ ms: 1 });
    expect(hasEnded(session, clock.now())).toBe(true);
  });

  it("lasts while used, but ends 180 days after sign-in however often it is used", () => {
    const clock = new FakeClock();
    let session = sessionAt(clock);
    for (let day = 20; day < 180; day += 20) {
      clock.advance({ days: 20 });
      expect(hasEnded(session, clock.now())).toBe(false);
      session = { ...session, lastUsedAt: clock.now() };
    }
    clock.set(new Date(session.createdAt.getTime() + 180 * DAY_MS - 1));
    expect(hasEnded(session, clock.now())).toBe(false);
    clock.advance({ ms: 1 });
    expect(hasEnded(session, clock.now())).toBe(true);
  });

  it("counts a sign-in as recent for 10 minutes", () => {
    const clock = new FakeClock();
    const session = sessionAt(clock);
    expect(recentSignInUntil(session).getTime() - clock.now().getTime()).toBe(10 * 60 * 1000);
  });

  it("moves the last use at most once a minute", () => {
    const clock = new FakeClock();
    const session = sessionAt(clock);
    clock.advance({ ms: 59_999 });
    expect(needsLastUsedUpdate(session, clock.now())).toBe(false);
    clock.advance({ ms: 1 });
    expect(needsLastUsedUpdate(session, clock.now())).toBe(true);
  });
});
