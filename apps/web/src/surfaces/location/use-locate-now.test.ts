import { problemTypes } from "@nothomealone/contracts";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiProblem } from "../../api/client.ts";
import { locateLocationMember } from "../../api/location.ts";
import { LOCATE_WAIT_MS, locateFailureOf, locatePhase, useLocateNow } from "./use-locate-now.ts";

vi.mock("../../api/location.ts", () => ({
  locateLocationMember: vi.fn<typeof locateLocationMember>(),
}));

const OLD = "2026-12-14T14:00:00.000Z";
const NEWER = "2026-12-14T14:05:00.000Z";
const ask = { askedAt: 1_000, positionAt: OLD };

const problem = (type: string, status: number) =>
  new ApiProblem({ type, title: "Problem", status });

describe("locatePhase", () => {
  it("is idle with no ask", () => {
    expect(locatePhase(undefined, OLD, 5_000)).toBe("idle");
  });

  it("is locating until a newer position or the wait's end", () => {
    expect(locatePhase(ask, OLD, 1_000)).toBe("locating");
    expect(locatePhase(ask, OLD, 1_000 + LOCATE_WAIT_MS - 1)).toBe("locating");
  });

  it("is no answer after the wait with no newer position", () => {
    expect(LOCATE_WAIT_MS).toBe(60_000);
    expect(locatePhase(ask, OLD, 1_000 + LOCATE_WAIT_MS)).toBe("no-answer");
  });

  it("ends with a newer position, even late", () => {
    expect(locatePhase(ask, NEWER, 2_000)).toBe("idle");
    expect(locatePhase(ask, NEWER, 1_000 + LOCATE_WAIT_MS)).toBe("idle");
  });

  it("takes any first position as the answer when there was none", () => {
    expect(locatePhase({ askedAt: 1_000, positionAt: undefined }, OLD, 2_000)).toBe("idle");
    expect(locatePhase({ askedAt: 1_000, positionAt: undefined }, undefined, 2_000)).toBe(
      "locating",
    );
  });
});

describe("locateFailureOf", () => {
  it("names the card's text for each refusal", () => {
    expect(locateFailureOf(problem(problemTypes.noPhoneToReach, 409))).toBe("noPhone");
    expect(locateFailureOf(problem(problemTypes.rateLimited, 429))).toBe("tooSoon");
    expect(locateFailureOf(problem(problemTypes.notSharedWithYou, 403))).toBe("failed");
    expect(locateFailureOf(new Error("offline"))).toBe("failed");
  });
});

describe("useLocateNow", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-14T15:00:00Z") });
    vi.mocked(locateLocationMember).mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks, then says no answer after 60 seconds", async () => {
    vi.mocked(locateLocationMember).mockResolvedValue(undefined);
    const { result } = renderHook(() => useLocateNow());
    expect(result.current.phaseOf("jan", OLD)).toBe("idle");

    act(() => {
      result.current.locate("jan", OLD);
    });
    expect(locateLocationMember).toHaveBeenCalledWith("jan");
    expect(result.current.phaseOf("jan", OLD)).toBe("locating");
    expect(result.current.phaseOf("ola", OLD)).toBe("idle");

    act(() => {
      vi.advanceTimersByTime(LOCATE_WAIT_MS - 1);
    });
    expect(result.current.phaseOf("jan", OLD)).toBe("locating");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.phaseOf("jan", OLD)).toBe("no-answer");
    expect(result.current.phaseOf("jan", NEWER)).toBe("idle");
  });

  it("drops the ask and gives the failure when the phone can't be asked", async () => {
    vi.mocked(locateLocationMember).mockRejectedValueOnce(
      new ApiProblem({ type: problemTypes.noPhoneToReach, title: "No phone", status: 409 }),
    );
    const { result } = renderHook(() => useLocateNow());
    await act(async () => {
      result.current.locate("jan", OLD);
      await Promise.resolve();
    });
    expect(result.current.phaseOf("jan", OLD)).toBe("idle");
    expect(result.current.failureOf("jan")).toBe("noPhone");

    vi.mocked(locateLocationMember).mockResolvedValueOnce(undefined);
    act(() => {
      result.current.locate("jan", OLD);
    });
    expect(result.current.failureOf("jan")).toBeUndefined();
    expect(result.current.phaseOf("jan", OLD)).toBe("locating");
  });

  it("says too soon for a rate limit", async () => {
    vi.mocked(locateLocationMember).mockRejectedValueOnce(
      new ApiProblem({ type: problemTypes.rateLimited, title: "Slow down", status: 429 }),
    );
    const { result } = renderHook(() => useLocateNow());
    await act(async () => {
      result.current.locate("jan", OLD);
      await Promise.resolve();
    });
    expect(result.current.failureOf("jan")).toBe("tooSoon");
  });
});
