import { describe, expect, it } from "vitest";
import { changesOf, type NotesOptions, releaseNotes, releaseTitle } from "./release-notes.ts";

const repository = "family/nothomealone";
const certificate = "3f2a".repeat(16);
const hash = (digit: string) => digit.repeat(40);

const options: NotesOptions = {
  repository,
  web: { version: "1.2.3", from: null, changes: "### Fixes\n\n- Keep the week" },
  mobile: {
    version: "0.4.0",
    from: null,
    changelog: "New:\n• Show the week\n",
    apiVersions: "v1",
    certificate,
  },
  firstTogether: false,
  beta: false,
};

describe("changesOf", () => {
  it("lists breaking changes, features and fixes, each linked to its commit", () => {
    expect(
      changesOf(
        [
          { hash: hash("a"), message: "fix(web): keep the week" },
          { hash: hash("b"), message: "feat: show the month\n\nBREAKING CHANGE: drops API v1" },
          { hash: hash("c"), message: "feat(server): send a digest" },
          { hash: hash("d"), message: "perf: load faster" },
          { hash: hash("e"), message: "chore: tidy" },
        ],
        repository,
      ),
    ).toBe(
      [
        "### Breaking changes",
        "",
        `- show the month ([bbbbbbb](https://github.com/${repository}/commit/${hash("b")}))`,
        "",
        "### Features",
        "",
        `- send a digest ([ccccccc](https://github.com/${repository}/commit/${hash("c")}))`,
        "",
        "### Fixes",
        "",
        `- keep the week ([aaaaaaa](https://github.com/${repository}/commit/${hash("a")}))`,
        `- load faster ([ddddddd](https://github.com/${repository}/commit/${hash("d")}))`,
      ].join("\n"),
    );
  });

  it("says so when no commit is a change a member sees", () => {
    expect(changesOf([{ hash: hash("e"), message: "chore: tidy" }], repository)).toBe(
      "Small improvements and fixes.",
    );
  });
});

describe("releaseNotes", () => {
  it("gives each app's changes, the files and how to check them", () => {
    const notes = releaseNotes(options);
    expect(notes).toContain("## Server and web app 1.2.3\n\n### Fixes\n\n- Keep the week\n");
    expect(notes).toContain(
      "## Android app 0.4.0\n\nNew:\n• Show the week\n\nSpeaks API versions: v1\n",
    );
    expect(notes).toContain("- `nothomealone-0.4.0.apk`: the signed Android app");
    expect(notes).toContain(`Android release certificate SHA-256: \`${certificate}\``);
    expect(notes).not.toContain("Updating a server from an earlier release");
  });

  it("names the release whose files an app that isn't bumped carries", () => {
    const notes = releaseNotes({
      ...options,
      mobile: { ...options.mobile, from: "web-1.2.2_mobile-0.4.0" },
    });
    expect(notes).toContain(
      "## Android app 0.4.0\n\nUnchanged: the same signed files as " +
        `[web-1.2.2_mobile-0.4.0](https://github.com/${repository}/releases/tag/web-1.2.2_mobile-0.4.0).\n`,
    );
    expect(notes).not.toContain("Speaks API versions");
  });

  it("tells servers from before the first release of both apps to update once by hand", () => {
    expect(releaseNotes({ ...options, firstTogether: true })).toContain(
      `curl -fsSL https://github.com/${repository}/releases/latest/download/install.sh | sudo bash`,
    );
  });
});

describe("a beta's notes", () => {
  it("open with what a beta is: a preview of the next release, built from main", () => {
    const notes = releaseNotes({
      ...options,
      mobile: { ...options.mobile, from: "web-1.2.2_mobile-0.4.0" },
      beta: true,
    });
    expect(
      notes.startsWith(
        "> **Beta** of the server and web app, built from `main`, a preview of the next release.",
      ),
    ).toBe(true);
    expect(notes).toContain("Include beta versions");
    expect(notes).toContain("The Android app is its last release, unchanged.");
    expect(releaseNotes(options)).not.toContain("**Beta**");
  });

  it("name the app's beta version and its changes when the app has a beta too", () => {
    const notes = releaseNotes({
      ...options,
      mobile: { ...options.mobile, version: "0.5.0-beta.1" },
      beta: true,
    });
    expect(notes).toContain("> **Beta** of the server, the web app and the Android app, built");
    expect(notes).toContain("## Android app 0.5.0-beta.1\n\nNew:\n• Show the week\n");
    expect(notes.toLowerCase()).not.toContain("unchanged");
  });
});

describe("releaseTitle", () => {
  it("names both versions", () => {
    expect(releaseTitle("1.2.3", "0.4.0")).toBe("NotHomeAlone 1.2.3 · app 0.4.0");
  });
});
