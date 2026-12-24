import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BumpError, bumpVersion, changelogOfInput } from "./bump.ts";
import { GRADLE_FILE } from "./gradle-version.ts";

const GRADLE_SNIPPET = `android {
    defaultConfig {
        applicationId = "com.notnullsoft.nothomealone"
        versionCode = 10900
        versionName = "1.9.0"
    }
}
`;

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "mobile-bump-"));
  await mkdir(dirname(join(root, GRADLE_FILE)), { recursive: true });
  await writeFile(join(root, GRADLE_FILE), GRADLE_SNIPPET);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("bumpVersion", () => {
  it("writes the literals and both changelog drafts", async () => {
    const written = await bumpVersion({
      root,
      version: "1.10.0",
      subjects: ["feat(today): show the week", "chore: tidy"],
    });
    expect(written).toEqual([
      GRADLE_FILE,
      "apps/mobile/fastlane/metadata/android/en-US/changelogs/1100099.txt",
      "apps/mobile/fastlane/metadata/android/pl-PL/changelogs/1100099.txt",
    ]);
    expect(await readFile(join(root, GRADLE_FILE), "utf8")).toBe(
      GRADLE_SNIPPET.replace("10900", "1100099").replace('"1.9.0"', '"1.10.0"'),
    );
    const [, english = "", polish = ""] = written;
    expect(await readFile(join(root, english), "utf8")).toBe("New:\n• Show the week\n");
    expect(await readFile(join(root, polish), "utf8")).toBe("Nowości:\n• Show the week\n");
  });

  it("writes a beta's version name and code", async () => {
    await bumpVersion({ root, version: "1.10.0-beta.2", subjects: [] });
    expect(await readFile(join(root, GRADLE_FILE), "utf8")).toBe(
      GRADLE_SNIPPET.replace("10900", "1100002").replace('"1.9.0"', '"1.10.0-beta.2"'),
    );
  });

  it.each(["1.9.0", "1.9.0-beta.1", "1.8.5", "0.99.99"])(
    "refuses %s, not above 1.9.0",
    async (version) => {
      await expect(bumpVersion({ root, version, subjects: [] })).rejects.toThrow(BumpError);
      await expect(bumpVersion({ root, version, subjects: [] })).rejects.toThrow(
        /current version 1\.9\.0 \(version code 10900\)/,
      );
      expect(await readFile(join(root, GRADLE_FILE), "utf8")).toBe(GRADLE_SNIPPET);
    },
  );

  it("refuses a version whose code is higher but whose name isn't", async () => {
    await writeFile(join(root, GRADLE_FILE), GRADLE_SNIPPET.replace('"1.9.0"', '"2.0.0"'));
    await expect(bumpVersion({ root, version: "1.10.0", subjects: [] })).rejects.toThrow(
      /current version 2\.0\.0/,
    );
  });

  it("refuses a version that isn't one", async () => {
    await expect(bumpVersion({ root, version: "2.0", subjects: [] })).rejects.toThrow(
      /not an app version/,
    );
  });
});

describe("bumpVersion with changelogs given", () => {
  it("writes a given changelog and drafts the language given none", async () => {
    const written = await bumpVersion({
      root,
      version: "1.10.0",
      subjects: ["feat(today): show the week"],
      changelogs: { "en-US": "", "pl-PL": "  Nowości:\n• Widok tygodnia  " },
    });
    const [, english = "", polish = ""] = written;
    expect(await readFile(join(root, english), "utf8")).toBe("New:\n• Show the week\n");
    expect(await readFile(join(root, polish), "utf8")).toBe("Nowości:\n• Widok tygodnia\n");
  });

  it("refuses a changelog longer than Play takes, and writes nothing", async () => {
    await expect(
      bumpVersion({
        root,
        version: "1.10.0",
        subjects: [],
        changelogs: { "en-US": "x".repeat(501) },
      }),
    ).rejects.toThrow(/en-US changelog has 501 characters; Play takes at most 500/);
    expect(await readFile(join(root, GRADLE_FILE), "utf8")).toBe(GRADLE_SNIPPET);
  });
});

describe("changelogOfInput", () => {
  it("starts a new line at each \\n", () => {
    expect(changelogOfInput("New:\\n• Show the week")).toBe("New:\n• Show the week");
  });
});
