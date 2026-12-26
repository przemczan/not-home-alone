import { expect, it } from "vitest";
import { nextTryAfter, type FailedTry } from "./retries.ts";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const at = new Date("2026-12-26T12:00:00.000Z");

function delayAfter(failed: Partial<FailedTry>): number | undefined {
  const next = nextTryAfter({
    tries: 1,
    at,
    giveUpAt: null,
    askedDelayMs: null,
    random: 0.5,
    ...failed,
  });
  return next === undefined ? undefined : next.getTime() - at.getTime();
}

it("waits longer after each try, a little varied, and gives up after the eighth", () => {
  const minutes = [1, 2, 3, 4, 5, 6, 7].map((tries) => (delayAfter({ tries }) ?? 0) / MINUTE_MS);
  expect(minutes).toEqual([1, 5, 30, 120, 360, 720, 1440]);
  expect(delayAfter({ random: 0 })).toBe(0.9 * MINUTE_MS);
  expect(delayAfter({ tries: 8 })).toBeUndefined();
});

it("follows a longer Retry-After, up to a day", () => {
  expect(delayAfter({ askedDelayMs: 10 * MINUTE_MS })).toBe(10 * MINUTE_MS);
  expect(delayAfter({ askedDelayMs: 1 })).toBe(MINUTE_MS);
  expect(delayAfter({ askedDelayMs: 3 * DAY_MS })).toBe(DAY_MS);
});

it("gives up when the next try would come too late", () => {
  const giveUpAt = new Date(at.getTime() + 4 * MINUTE_MS);
  expect(delayAfter({ giveUpAt })).toBe(MINUTE_MS);
  expect(delayAfter({ giveUpAt, tries: 2 })).toBeUndefined();
});
