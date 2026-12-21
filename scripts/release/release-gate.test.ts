import { describe, expect, it } from "vitest";
import {
  type GitHubRelease,
  latestRelease,
  needsApproval,
  parseReleases,
  summaryLine,
} from "./release-gate.ts";

const stable: GitHubRelease = {
  tagName: "web-1.4.0_mobile-0.3.0",
  isDraft: false,
  isPrerelease: false,
  publishedAt: "2026-12-01T10:00:00Z",
};
const beta: GitHubRelease = {
  tagName: "v1.4.1-beta.1",
  isDraft: false,
  isPrerelease: true,
  publishedAt: "2026-12-10T10:00:00Z",
};
const nextStable = { tag: "web-1.4.1_mobile-0.3.0", beta: false };
const nextBeta = { tag: "v1.4.1-beta.2", beta: true };

function gateFor(releases: readonly GitHubRelease[], plan: typeof nextStable) {
  const latest = latestRelease(releases);
  return { line: summaryLine(latest, plan), gate: needsApproval(latest, plan) };
}

describe("the release gate", () => {
  it("says there is no latest release yet, and needs no approval for a first stable release", () => {
    expect(gateFor([], nextStable)).toEqual({
      line: "latest: none, releasing: web-1.4.1_mobile-0.3.0 (stable)",
      gate: false,
    });
    expect(summaryLine(null, { tag: null, beta: false })).toBe("latest: none, releasing: nothing");
  });

  it("needs no approval for a stable release after a stable one", () => {
    expect(gateFor([stable], nextStable)).toEqual({
      line: "latest: web-1.4.0_mobile-0.3.0 (stable), releasing: web-1.4.1_mobile-0.3.0 (stable)",
      gate: false,
    });
  });

  it("needs approval for a beta after a stable release", () => {
    expect(gateFor([stable], nextBeta)).toEqual({
      line: "latest: web-1.4.0_mobile-0.3.0 (stable), releasing: v1.4.1-beta.2 (beta)",
      gate: true,
    });
  });

  it("needs approval for a stable release after a beta, the newest published one", () => {
    expect(gateFor([stable, beta], nextStable)).toEqual({
      line: "latest: v1.4.1-beta.1 (beta), releasing: web-1.4.1_mobile-0.3.0 (stable)",
      gate: true,
    });
  });

  it("ignores drafts", () => {
    const draft = { ...beta, isDraft: true, publishedAt: "2026-12-20T10:00:00Z" };
    expect(gateFor([stable, draft], nextStable).gate).toBe(false);

    const unpublished = parseReleases(
      JSON.stringify([{ ...draft, isDraft: false, publishedAt: null }]),
    );
    expect(unpublished).toEqual([{ ...draft, isDraft: false, publishedAt: "" }]);
    expect(latestRelease(unpublished)).toBeNull();
  });
});
