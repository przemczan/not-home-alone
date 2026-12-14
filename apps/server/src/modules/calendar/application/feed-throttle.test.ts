import { describe, expect, it } from "vitest";
import { FakeClock } from "../../../test-support/fake-clock.ts";
import {
  ADDRESS_BLOCK_MS,
  FETCHES_PER_HOUR,
  FeedThrottle,
  WRONG_LINKS_PER_MINUTE,
} from "./feed-throttle.ts";

const MINUTE_MS = 60 * 1000;

describe("FeedThrottle", () => {
  it("blocks an address for 15 minutes on its 21st wrong link in a minute", () => {
    const clock = new FakeClock();
    const throttle = new FeedThrottle(clock);
    for (let wrong = 0; wrong < WRONG_LINKS_PER_MINUTE; wrong += 1) {
      expect(throttle.wrongLink("10.0.0.1")).toBe(0);
    }
    expect(throttle.addressWaitMs("10.0.0.1")).toBe(0);

    expect(throttle.wrongLink("10.0.0.1")).toBe(ADDRESS_BLOCK_MS);
    expect(throttle.addressWaitMs("10.0.0.1")).toBe(ADDRESS_BLOCK_MS);
    expect(throttle.addressWaitMs("10.0.0.2")).toBe(0);

    clock.advance({ minutes: 14 });
    expect(throttle.addressWaitMs("10.0.0.1")).toBe(MINUTE_MS);
    clock.advance({ minutes: 1 });
    expect(throttle.addressWaitMs("10.0.0.1")).toBe(0);
    // The minute's count is long gone, so the address starts again.
    expect(throttle.wrongLink("10.0.0.1")).toBe(0);
  });

  it("forgets wrong links a minute old", () => {
    const clock = new FakeClock();
    const throttle = new FeedThrottle(clock);
    for (let wrong = 0; wrong < WRONG_LINKS_PER_MINUTE; wrong += 1) throttle.wrongLink("10.0.0.1");
    clock.advance({ minutes: 1 });
    expect(throttle.wrongLink("10.0.0.1")).toBe(0);
    expect(throttle.addressWaitMs("10.0.0.1")).toBe(0);
  });

  it("lets a link be fetched 60 times an hour, then answers how long until the oldest leaves", () => {
    const clock = new FakeClock();
    const throttle = new FeedThrottle(clock);
    for (let fetch = 0; fetch < FETCHES_PER_HOUR; fetch += 1) {
      expect(throttle.fetched("abcdefghijkl")).toBe(0);
      clock.advance({ ms: 1000 });
    }
    // The first fetch was 60 seconds ago: it leaves the hour in 59 minutes.
    expect(throttle.fetched("abcdefghijkl")).toBe(59 * MINUTE_MS);
    expect(throttle.fetched("mnopqrstuvwx")).toBe(0);

    clock.advance({ minutes: 59 });
    expect(throttle.fetched("abcdefghijkl")).toBe(0);
  });
});
