import { describe, expect, it } from "vitest";
import { type ListedRelease, newestAppTag, notesWithAppLink } from "./app-release-link.ts";

const release = (tagName: string, flags: Partial<ListedRelease> = {}): ListedRelease => ({
  tagName,
  isDraft: false,
  isPrerelease: false,
  ...flags,
});

describe("newestAppTag", () => {
  it("picks the highest app version, not the newest listed", () => {
    expect(
      newestAppTag([
        release("mobile-v1.2.0"),
        release("mobile-v1.10.0"),
        release("mobile-v1.9.9"),
        release("v3.0.0"),
      ]),
    ).toBe("mobile-v1.10.0");
  });

  it("leaves out drafts, prereleases and other tags", () => {
    expect(
      newestAppTag([
        release("mobile-v2.0.0", { isDraft: true }),
        release("mobile-v1.5.0", { isPrerelease: true }),
        release("mobile-v1.0.0-rc.1"),
        release("mobile-v1.0.0"),
      ]),
    ).toBe("mobile-v1.0.0");
  });

  it("is null when there is no app release yet", () => {
    expect(newestAppTag([release("v1.0.0")])).toBeNull();
  });
});

describe("notesWithAppLink", () => {
  const repository = "owner/nothomealone";

  it("adds a link line at the end", () => {
    expect(notesWithAppLink("## Features\n\n- one\n", repository, "mobile-v1.2.3")).toBe(
      "## Features\n\n- one\n\n**Android app:** the newest app release is " +
        "[mobile-v1.2.3](https://github.com/owner/nothomealone/releases/tag/mobile-v1.2.3).\n",
    );
  });

  it("says so when there is no app release yet", () => {
    expect(notesWithAppLink("Notes", repository, null)).toBe(
      "Notes\n\n**Android app:** no app release yet.\n",
    );
  });

  it("replaces an earlier link, so a re-run doesn't repeat it", () => {
    const once = notesWithAppLink("Notes\n", repository, null);
    const twice = notesWithAppLink(once, repository, "mobile-v1.0.0");

    expect(twice.match(/\*\*Android app:\*\*/g)).toHaveLength(1);
    expect(twice).toContain("mobile-v1.0.0");
    expect(notesWithAppLink(twice, repository, "mobile-v1.0.0")).toBe(twice);
  });
});
