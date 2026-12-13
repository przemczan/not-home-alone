import { afterEach, describe, expect, it, vi } from "vitest";
import { silentLogger } from "../test-support/test-app.ts";
import { HourlyChores, type HourlyChore } from "./hourly-chores.ts";

const HOUR_MS = 60 * 60 * 1000;

function chore(name: string, run: () => void | Promise<void>): HourlyChore {
  return { name, run };
}

describe("HourlyChores", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("runs every chore at start and then every hour", () => {
    vi.useFakeTimers();
    const first = vi.fn<() => void>();
    const second = vi.fn<() => void>();
    const chores = new HourlyChores({
      chores: [chore("first", first), chore("second", second)],
      logger: silentLogger,
    });

    chores.start();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(HOUR_MS - 1);
    expect(first).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(2);
    chores.stop();
  });

  it("stops running them after stop", () => {
    vi.useFakeTimers();
    const run = vi.fn<() => void>();
    const chores = new HourlyChores({ chores: [chore("only", run)], logger: silentLogger });
    chores.start();
    chores.stop();
    vi.advanceTimersByTime(5 * HOUR_MS);
    expect(run).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("logs a chore that fails and still runs the others", () => {
    const error = vi.spyOn(silentLogger, "error");
    const after = vi.fn<() => void>();
    const chores = new HourlyChores({
      chores: [
        chore("failing", () => {
          throw new Error("disk");
        }),
        chore("after", after),
      ],
      logger: silentLogger,
    });

    expect(() => {
      chores.runAll();
    }).not.toThrow();
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ chore: "failing" }),
      expect.any(String),
    );
    expect(after).toHaveBeenCalledTimes(1);
  });

  it("logs an async chore that rejects and still runs the others", async () => {
    const error = vi.spyOn(silentLogger, "error");
    const after = vi.fn<() => void>();
    const chores = new HourlyChores({
      chores: [chore("rejecting", () => Promise.reject(new Error("disk"))), chore("after", after)],
      logger: silentLogger,
    });

    chores.runAll();
    expect(after).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(error).toHaveBeenCalledWith(
        expect.objectContaining({ chore: "rejecting" }),
        expect.any(String),
      );
    });
  });
});
