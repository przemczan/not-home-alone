import { describe, expect, it } from "vitest";
import { CHANGELOG_LIMIT, changelogPath, draftChangelog, newestTag } from "./changelog.ts";

const subjects = [
  "feat(shopping-list): condense the list screen so the items come first",
  "fix: keep the session after a restart",
  "chore: update dependencies",
  "Merge main from origin into initiative/emails",
  "feat!: confirm the account email",
  "docs(mobile): explain releases",
  "refactor(api): split the client",
];

describe("draftChangelog", () => {
  it("lists features and fixes under their headings, without their prefixes", () => {
    expect(draftChangelog(subjects, "en-US")).toBe(
      [
        "New:",
        "• Condense the list screen so the items come first",
        "• Confirm the account email",
        "",
        "Fixed:",
        "• Keep the session after a restart",
      ].join("\n"),
    );
  });

  it("puts the English text under Polish headings for pl-PL", () => {
    expect(draftChangelog(subjects, "pl-PL")).toBe(
      [
        "Nowości:",
        "• Condense the list screen so the items come first",
        "• Confirm the account email",
        "",
        "Poprawki:",
        "• Keep the session after a restart",
      ].join("\n"),
    );
  });

  it("leaves out a heading with nothing under it", () => {
    expect(draftChangelog(["fix(today): show the right day"], "en-US")).toBe(
      "Fixed:\n• Show the right day",
    );
  });

  it("lists the same change once", () => {
    expect(draftChangelog(["fix: a", "fix(x): a"], "en-US")).toBe("Fixed:\n• A");
  });

  it("says something neutral when there are no features or fixes", () => {
    expect(draftChangelog(["chore: tidy"], "en-US")).toBe("Small improvements and fixes.");
    expect(draftChangelog([], "pl-PL")).toBe("Drobne poprawki i ulepszenia.");
  });

  it("drops the last bullets that don't fit, and says so", () => {
    const many = Array.from({ length: 40 }, (_, index) => `fix: change number ${index} of many`);
    const text = draftChangelog(["feat: one new thing", ...many], "en-US");
    expect(text.length).toBeLessThanOrEqual(CHANGELOG_LIMIT);
    expect(text.startsWith("New:\n• One new thing\n\nFixed:\n• Change number 0 of many\n")).toBe(
      true,
    );
    expect(text.endsWith("\n• …")).toBe(true);
    expect(text).not.toContain("number 39");
  });
});

describe("changelogPath", () => {
  it("is fastlane's file of the version code", () => {
    expect(changelogPath("pl-PL", 10203)).toBe(
      "apps/mobile/fastlane/metadata/android/pl-PL/changelogs/10203.txt",
    );
  });
});

describe("newestTag", () => {
  it("picks the highest app version, not the last listed or the server's", () => {
    expect(newestTag(["mobile-v1.10.0", "mobile-v1.9.0", "v9.0.0", "mobile-v1.2"])).toBe(
      "mobile-v1.10.0",
    );
  });

  it("leaves out betas", () => {
    expect(newestTag(["mobile-v1.9.0", "mobile-beta-v1.10.0-beta.1"])).toBe("mobile-v1.9.0");
  });

  it("is null without app tags", () => {
    expect(newestTag(["v1.0.0"])).toBeNull();
  });
});
