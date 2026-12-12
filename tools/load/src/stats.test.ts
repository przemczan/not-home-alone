import { describe, expect, it } from "vitest";
import {
  chooseAction,
  fellBehind,
  jitteredDelaySeconds,
  maximum,
  median,
  p95,
  pick,
  quantile,
} from "./stats.ts";

/** Answers the given numbers in turn, as a seeded Math.random would. */
function sequence(...values: number[]): () => number {
  let index = 0;
  return () => values[index++ % values.length] ?? 0;
}

describe("quantile", () => {
  it("takes the nearest rank, whatever the order given", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2);
    expect(quantile([10, 20, 30, 40], 0)).toBe(10);
    expect(quantile([10, 20, 30, 40], 1)).toBe(40);
  });

  it("gives p95 as the value 95 % of values are at or below", () => {
    const values = Array.from({ length: 100 }, (_, index) => index + 1);
    expect(p95(values)).toBe(95);
    expect(p95([7])).toBe(7);
  });

  it("is undefined for no values", () => {
    expect(median([])).toBeUndefined();
    expect(p95([])).toBeUndefined();
    expect(maximum([])).toBeUndefined();
  });

  it("takes more values than a call takes arguments, as a long stress run records", () => {
    const values = Array.from({ length: 1_000_000 }, (_, index) => 999_999 - index);
    expect(maximum(values)).toBe(999_999);
    expect(median(values)).toBe(499_999);
    expect(p95(values)).toBe(949_999);
  });

  it("refuses a quantile outside 0–1", () => {
    expect(() => quantile([1], 1.5)).toThrow(RangeError);
  });

  it("leaves the values it is given as they were", () => {
    const values = [3, 1, 2];
    median(values);
    expect(values).toEqual([3, 1, 2]);
  });
});

describe("jitteredDelaySeconds", () => {
  it("spreads the delay ±50 % around the mean", () => {
    expect(jitteredDelaySeconds(10, () => 0)).toBe(5);
    expect(jitteredDelaySeconds(10, () => 0.5)).toBe(10);
    expect(jitteredDelaySeconds(10, () => 0.999)).toBeCloseTo(14.99);
  });

  it("averages the mean over many draws", () => {
    const random = sequence(0.125, 0.375, 0.625, 0.875);
    const delays = Array.from({ length: 400 }, () => jitteredDelaySeconds(2, random));
    expect(delays.reduce((sum, delay) => sum + delay, 0) / delays.length).toBeCloseTo(2);
  });
});

describe("chooseAction", () => {
  it("chooses among adding, ticking and unticking", () => {
    const counts = { open: 3, bought: 2 };
    expect(chooseAction(counts, 40, () => 0)).toBe("add");
    expect(chooseAction(counts, 40, () => 0.5)).toBe("tick");
    expect(chooseAction(counts, 40, () => 0.99)).toBe("untick");
  });

  it("doesn't tick on a list with nothing open, nor untick with nothing bought", () => {
    expect(chooseAction({ open: 0, bought: 4 }, 40, () => 0.99)).toBe("untick");
    expect(chooseAction({ open: 0, bought: 4 }, 40, () => 0)).toBe("add");
    expect(chooseAction({ open: 4, bought: 0 }, 40, () => 0.99)).toBe("tick");
  });

  it("stops adding once a list holds twice its seeded items", () => {
    expect(chooseAction({ open: 50, bought: 30 }, 40, () => 0)).toBe("tick");
    expect(chooseAction({ open: 50, bought: 29 }, 40, () => 0)).toBe("add");
  });

  it("adds to an empty list", () => {
    expect(chooseAction({ open: 0, bought: 0 }, 40, () => 0.7)).toBe("add");
  });
});

describe("pick", () => {
  it("picks by the random number and is undefined for none", () => {
    expect(pick(["a", "b", "c"], () => 0)).toBe("a");
    expect(pick(["a", "b", "c"], () => 0.99)).toBe("c");
    expect(pick([], () => 0)).toBeUndefined();
  });
});

describe("fellBehind", () => {
  it("flags a load under 80 % of its target rate", () => {
    expect(fellBehind(0.31, 0.6)).toBe(true);
    expect(fellBehind(0.5, 0.6)).toBe(false);
    expect(fellBehind(0.6, 0.6)).toBe(false);
  });

  it("never flags a load with no target, such as idle sockets", () => {
    expect(fellBehind(0, 0)).toBe(false);
  });
});
