import { describe, expect, it } from "vitest";
import { eventPath } from "./event-path.ts";

describe("eventPath", () => {
  it("is the event's screen in the calendar", () => {
    expect(eventPath("0b6a1d2e-6a51-4a8e-9a8f-5b2c3d4e5f60")).toBe(
      "/calendar/events/0b6a1d2e-6a51-4a8e-9a8f-5b2c3d4e5f60",
    );
  });

  it("encodes an id, so it stays one segment of the path", () => {
    expect(eventPath("a/b?c")).toBe("/calendar/events/a%2Fb%3Fc");
  });
});
