import { describe, expect, it } from "vitest";
import { ApiError } from "./api.ts";
import { errorReason, eventKey, Recorder } from "./recorder.ts";

describe("Recorder", () => {
  it("times each event from the start of its write", () => {
    const recorder = new Recorder();
    const key = eventKey("shopping-list.item-ticked", "item-1");
    recorder.recordWrite(key, 1000, 1030);
    recorder.recordEvent(key, 1040);
    recorder.recordEvent(key, 1100);

    const report = recorder.report(10);
    expect(report.writes).toBe(1);
    expect(report.writesPerSecond).toBe(0.1);
    expect(report.writeMilliseconds).toEqual({ p50: 30, p95: 30, max: 30 });
    expect(report.eventsReceived).toBe(2);
    expect(report.writeToEventMilliseconds).toEqual({ p50: 40, p95: 100, max: 100 });
  });

  it("times an event that arrived before its write's answer once the answer comes", () => {
    const recorder = new Recorder();
    const key = eventKey("shopping-list.item-added", "item-2");
    recorder.recordEvent(key, 1020);
    expect(recorder.report(1).writeToEventMilliseconds.p50).toBeNull();

    recorder.recordWrite(key, 1000, 1050);
    expect(recorder.report(1).writeToEventMilliseconds).toEqual({ p50: 20, p95: 20, max: 20 });
  });

  it("times an event that comes before its answer from its own write, not the item's previous one", () => {
    const recorder = new Recorder();
    const key = eventKey("shopping-list.item-ticked", "item-3");
    recorder.recordWriteStarted(key, 1000);
    recorder.recordEvent(key, 1010);
    recorder.recordWrite(key, 1000, 1020);

    recorder.recordWriteStarted(key, 9000);
    recorder.recordEvent(key, 9005);
    recorder.recordWrite(key, 9000, 9030);

    expect(recorder.report(10).writeToEventMilliseconds).toEqual({ p50: 5, p95: 10, max: 10 });
  });

  it("reports a run with a million event receipts", () => {
    const recorder = new Recorder();
    const key = eventKey("shopping-list.item-ticked", "item-4");
    recorder.recordWriteStarted(key, 0);
    for (let receivedAt = 1; receivedAt <= 1_000_000; receivedAt++) {
      recorder.recordEvent(key, receivedAt);
    }
    expect(recorder.report(600).writeToEventMilliseconds.max).toBe(1_000_000);
  });

  it("reports nulls and no rate for an empty run", () => {
    const report = new Recorder().report(0);
    expect(report.writesPerSecond).toBe(0);
    expect(report.writeMilliseconds).toEqual({ p50: null, p95: null, max: null });
    expect(report.catchUps).toEqual({ none: 0, replayed: 0, "refetch-all": 0 });
    expect(report.errorReasons).toEqual({});
  });

  it("counts write and refetch errors by their reason", () => {
    const recorder = new Recorder();
    const timeout = new TypeError("fetch failed", {
      cause: Object.assign(new Error("Headers Timeout Error"), { code: "UND_ERR_HEADERS_TIMEOUT" }),
    });
    recorder.recordWriteError(timeout);
    recorder.recordRefetchError(timeout);
    recorder.recordRefetchError(new ApiError(429, "GET /api/v1/x answered 429"));

    const report = recorder.report(1);
    expect(report.writeErrors).toBe(1);
    expect(report.refetchErrors).toBe(2);
    expect(report.errorReasons).toEqual({
      "fetch failed: UND_ERR_HEADERS_TIMEOUT": 2,
      "HTTP 429": 1,
    });
  });
});

describe("errorReason", () => {
  it("falls back to the cause's message, then the error's, then the value", () => {
    expect(errorReason(new Error("fetch failed", { cause: new Error("other side closed") }))).toBe(
      "fetch failed: other side closed",
    );
    expect(errorReason(new Error("Unexpected end of JSON input"))).toBe(
      "Unexpected end of JSON input",
    );
    expect(errorReason("aborted")).toBe("aborted");
  });
});
