import { describe, expect, it } from "vitest";
import {
  liveVersionCode,
  requestedRelease,
  trackReleasesAfter,
  type ReleaseRequest,
  type TrackRelease,
} from "./track-releases.ts";

const live: TrackRelease = { name: "1.0.1", versionCodes: ["10001"], status: "completed" };
const request = (overrides: Partial<ReleaseRequest> = {}): ReleaseRequest => ({
  track: "internal",
  mode: "live",
  versionCode: 10003,
  versionName: "1.0.3",
  releaseNotes: [],
  ...overrides,
});

describe("track releases", () => {
  it("a live testing release replaces everything on the track", () => {
    const release = requestedRelease(request());
    expect(release.status).toBe("completed");
    expect(trackReleasesAfter([live], release)).toEqual([release]);
  });

  it("production is always a draft", () => {
    expect(requestedRelease(request({ track: "production", mode: "live" })).status).toBe("draft");
  });

  it("a draft keeps what is live and replaces an older draft or the same version code", () => {
    const rolling: TrackRelease = {
      name: "1.0.2",
      versionCodes: ["10002"],
      status: "inProgress",
      userFraction: 0.2,
    };
    const oldDraft: TrackRelease = { name: "1.0.3", versionCodes: ["10003"], status: "draft" };
    const otherDraft: TrackRelease = { name: "1.0.4", versionCodes: ["10004"], status: "draft" };
    const draft = requestedRelease(request({ track: "production" }));
    expect(trackReleasesAfter([live, rolling, oldDraft], draft)).toEqual([live, rolling, draft]);
    expect(trackReleasesAfter([live, otherDraft], draft)).toEqual([live, draft]);
  });

  it("unknown tracks and modes are refused", () => {
    expect(() => requestedRelease(request({ track: "closed" }))).toThrow(/Unknown track/);
    expect(() => requestedRelease(request({ mode: "halt" }))).toThrow(/Unknown mode/);
  });

  it("the live version code is the highest one users get", () => {
    const rolling: TrackRelease = { versionCodes: ["10002"], status: "inProgress" };
    const draft: TrackRelease = { versionCodes: ["10003"], status: "draft" };
    expect(liveVersionCode([live, rolling, draft])).toBe(10002);
    expect(liveVersionCode([draft])).toBeUndefined();
  });

  it("release notes go on the release only when there are some", () => {
    expect(requestedRelease(request())).not.toHaveProperty("releaseNotes");
    const notes = [{ language: "en-US", text: "Fixes" }];
    expect(requestedRelease(request({ releaseNotes: notes })).releaseNotes).toEqual(notes);
  });
});
