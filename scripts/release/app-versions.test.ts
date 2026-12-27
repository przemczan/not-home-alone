import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GRADLE_FILE } from "../../tools/mobile-release/src/gradle-version.ts";
import {
  devOutputLines,
  lastRelease,
  nextBetaNumber,
  outputLines,
  parseVersion,
  planBeta,
  planDev,
  planRelease,
  releaseHolding,
  releaseTagOf,
  versionsOfReleaseTag,
} from "./app-versions.ts";

const v = (text: string) => {
  const version = parseVersion(text);
  if (version === null) throw new Error(`${text} is not a version`);
  return version;
};

const gradle = (name: string, code: number) => `android {
    defaultConfig {
        versionCode = ${code}
        versionName = "${name}"
    }
}
`;

let root: string;

function git(...args: string[]): string {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com",
    },
  }).trim();
}

async function commit(message: string, files: Record<string, string>): Promise<void> {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  git("add", "--all");
  git("commit", "--quiet", "--message", message);
}

/** What Release's publish job does: v<web> on main's HEAD, mobile-v<mobile> on a release commit. */
async function release(): Promise<void> {
  const plan = await planRelease(root);
  if (plan.tag === null) throw new Error("Nothing to release");
  if (plan.web.bumped) git("tag", `v${outputValue(plan, "web_version")}`);
  let target = plan.commit;
  if (plan.mobile.bumped) {
    const version = outputValue(plan, "mobile_version");
    git("switch", "--quiet", "--detach");
    await commit(`chore(mobile): release ${version}`, { [GRADLE_FILE]: gradle(version, 1) });
    target = git("rev-parse", "HEAD");
    git("tag", `mobile-v${version}`);
    git("switch", "--quiet", "main");
  }
  git("tag", plan.tag, target);
}

function outputValue(plan: Awaited<ReturnType<typeof planRelease>>, name: string): string {
  const line = outputLines(plan).find((entry) => entry.startsWith(`${name}=`));
  return line?.slice(name.length + 1) ?? "";
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "app-versions-"));
  git("init", "--quiet", "--initial-branch=main");
  await commit("feat: the first of both apps", {
    [GRADLE_FILE]: gradle("0.1.0", 100),
    "apps/server/src/index.ts": "export {};\n",
  });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("planRelease", () => {
  it("bumps both apps at the first release: the web app to 1.0.0, the app from build.gradle.kts", async () => {
    const plan = await planRelease(root);
    expect(outputLines(plan)).toEqual([
      `commit=${git("rev-parse", "HEAD")}`,
      "release=true",
      "beta=false",
      "web_version=1.0.0",
      "web_bumped=true",
      "web_from=",
      "mobile_version=0.2.0",
      "mobile_bumped=true",
      "mobile_from=",
      "tag=web-1.0.0_mobile-0.2.0",
    ]);
  });

  it("starts the next run from the versions just released, though the app's tag is off main", async () => {
    await release();

    const plan = await planRelease(root);
    expect(plan.tag).toBeNull();
    expect(plan.web).toEqual({
      version: v("1.0.0"),
      beta: null,
      bumped: false,
      from: "web-1.0.0_mobile-0.2.0",
    });
    expect(plan.mobile).toEqual({
      version: v("0.2.0"),
      beta: null,
      bumped: false,
      from: "web-1.0.0_mobile-0.2.0",
    });
  });

  it("bumps only the app whose folders a commit touched", async () => {
    await release();
    await commit("fix(web): keep the week", { "apps/web/src/week.ts": "export {};\n" });

    const plan = await planRelease(root);
    expect(plan.web).toEqual({ version: v("1.0.1"), beta: null, bumped: true, from: null });
    expect(plan.mobile).toEqual({
      version: v("0.2.0"),
      beta: null,
      bumped: false,
      from: "web-1.0.0_mobile-0.2.0",
    });
    expect(plan.tag).toBe("web-1.0.1_mobile-0.2.0");

    await release();
    await commit("feat(mobile): show the week", { "apps/mobile/shared/week.kt": "" });
    const next = await planRelease(root);
    expect(next.web).toEqual({
      version: v("1.0.1"),
      beta: null,
      bumped: false,
      from: "web-1.0.1_mobile-0.2.0",
    });
    expect(next.mobile).toEqual({ version: v("0.3.0"), beta: null, bumped: true, from: null });
  });

  it("bumps both apps for a shared package, and neither for the docs", async () => {
    await release();
    await commit("feat: document the week", { "docs/week.md": "# Week\n" });
    expect((await planRelease(root)).tag).toBeNull();

    await commit("fix: translate the week", { "packages/translations/week.json": "{}\n" });
    const plan = await planRelease(root);
    expect(plan.web.version).toEqual(v("1.0.1"));
    expect(plan.mobile.version).toEqual(v("0.2.1"));
  });

  it("bumps neither app for the iPhone app's own files, as it is never released", async () => {
    await release();
    await commit("feat(mobile): build for an iPhone", {
      "apps/mobile/iosApp/App/App.swift": "",
      "apps/mobile/scripts/ios-family-server.ts": "export {};\n",
      "apps/mobile/shared/src/iosMain/kotlin/com/nothomealone/App.ios.kt": "",
    });
    expect((await planRelease(root)).tag).toBeNull();
  });

  it("makes a breaking change a major release", async () => {
    await release();
    await commit("feat(server)!: drop API v1", { "apps/server/src/index.ts": "export {}; //\n" });
    expect((await planRelease(root)).web.version).toEqual(v("2.0.0"));
  });

  it("refuses an app never released when nothing calls for its release", async () => {
    await rm(join(root, ".git"), { recursive: true });
    git("init", "--quiet", "--initial-branch=main");
    await commit("chore: start", { [GRADLE_FILE]: gradle("0.1.0", 100), "README.md": "\n" });
    git("tag", "mobile-v0.1.0");
    await expect(planRelease(root)).rejects.toThrow(
      /The web app has never been released, and none of its commits calls for a release/,
    );
  });
});

describe("planBeta", () => {
  it("makes a beta of the web app's next version from main, carrying the app's last release", async () => {
    await release();
    await commit("feat(web): plan the week", { "apps/web/src/week.ts": "export {};\n" });

    const plan = await planBeta(root);
    expect(outputLines(plan)).toEqual([
      `commit=${git("rev-parse", "HEAD")}`,
      "release=true",
      "beta=true",
      "web_version=1.1.0-beta.1",
      "web_bumped=true",
      "web_from=",
      "mobile_version=0.2.0",
      "mobile_bumped=false",
      "mobile_from=web-1.0.0_mobile-0.2.0",
      "tag=v1.1.0-beta.1",
    ]);
  });

  it("numbers the next beta after the last one, and leaves the next release's version alone", async () => {
    await release();
    await commit("fix(web): keep the week", { "apps/web/src/week.ts": "export {};\n" });
    git("tag", "v1.0.1-beta.1");
    await commit("fix(web): keep the day", { "apps/web/src/day.ts": "export {};\n" });
    git("tag", "v1.0.1-beta.2");
    await commit("fix(web): keep the month", { "apps/web/src/month.ts": "export {};\n" });

    expect((await planBeta(root)).tag).toBe("v1.0.1-beta.3");

    const next = await planRelease(root);
    expect(next.web.version).toEqual(v("1.0.1"));
    expect(next.tag).toBe("web-1.0.1_mobile-0.2.0");
  });

  it("makes a patch beta when no commit calls for a release", async () => {
    await release();
    await commit("docs: the week", { "docs/week.md": "# Week\n" });

    expect((await planBeta(root)).tag).toBe("v1.0.1-beta.1");
  });

  it("makes a beta of the app too when its commits call for a release, moving no release's version", async () => {
    await release();
    await commit("feat(mobile): show the week", { "apps/mobile/shared/week.kt": "" });
    git("tag", "mobile-beta-v0.3.0-beta.1");

    const plan = await planBeta(root);
    expect(outputLines(plan)).toEqual(
      expect.arrayContaining([
        "mobile_version=0.3.0-beta.2",
        "mobile_bumped=true",
        "mobile_from=",
        "tag=v1.0.1-beta.1",
      ]),
    );
    expect((await planRelease(root)).tag).toBe("web-1.0.0_mobile-0.3.0");
  });

  it("refuses an app beta below one already out, but not the stable release", async () => {
    await release();
    git("tag", "mobile-beta-v0.3.0-beta.1");
    await commit("fix(mobile): keep the week", { "apps/mobile/shared/week.kt": "" });

    await expect(planBeta(root)).rejects.toThrow(
      /would be 0\.2\.1-beta\.1, below 0\.3\.0-beta\.1, which is already out/,
    );
    expect((await planRelease(root)).mobile.version).toEqual(v("0.2.1"));
  });

  it("refuses a 99th beta of one app version", async () => {
    await release();
    await commit("feat(mobile): show the week", { "apps/mobile/shared/week.kt": "" });
    git("tag", "mobile-beta-v0.3.0-beta.98");

    await expect(planBeta(root)).rejects.toThrow(/at most 98 betas/);
  });

  it("refuses a beta of a HEAD that already carries a beta's or a release's tag", async () => {
    await release();
    await expect(planBeta(root)).rejects.toThrow(
      "main's HEAD is already v1.0.0: nothing new to test",
    );

    await commit("fix(web): keep the week", { "apps/web/src/week.ts": "export {};\n" });
    git("tag", "v1.0.1-beta.1");
    await expect(planBeta(root)).rejects.toThrow(
      "main's HEAD is already v1.0.1-beta.1: nothing new to test",
    );
  });
});

describe("planDev", () => {
  it("versions a branch's build as the next release with -dev+<sha7>, with its commit and branch", async () => {
    await release();
    git("switch", "--quiet", "--create", "feature/week");
    await commit("feat(web): plan the week", { "apps/web/src/week.ts": "export {};\n" });
    const head = git("rev-parse", "HEAD");

    expect(devOutputLines(await planDev(root, undefined))).toEqual([
      `version=1.1.0-dev+${head.slice(0, 7)}`,
      `commit=${head}`,
      "branch=feature/week",
    ]);
  });
});

describe("nextBetaNumber", () => {
  it("counts only the betas of the same version", () => {
    const tags = ["v1.2.0-beta.1", "v1.2.0-beta.10", "v1.2.0-beta.2", "v1.3.0-beta.4", "v1.2.0"];
    expect(nextBetaNumber(v("1.2.0"), tags)).toBe(11);
    expect(nextBetaNumber(v("1.4.0"), tags)).toBe(1);
  });
});

describe("lastRelease", () => {
  it("takes the app's highest tag, leaving out prereleases and the other app's tags", () => {
    const tags = [
      "v1.2.0",
      "v1.10.0",
      "v2.0.0-rc.1",
      "mobile-v3.0.0",
      "mobile-beta-v4.0.0-beta.1",
      "web-9.0.0_mobile-3.0.0",
    ];
    expect(lastRelease("web", tags)).toEqual({ tag: "v1.10.0", version: v("1.10.0") });
    expect(lastRelease("mobile", tags)).toEqual({ tag: "mobile-v3.0.0", version: v("3.0.0") });
    expect(lastRelease("mobile", ["v1.0.0"])).toBeNull();
  });
});

describe("releaseHolding", () => {
  it("takes the newest release that carries the version", () => {
    const tags = ["web-1.0.0_mobile-0.2.0", "web-1.0.0_mobile-0.3.0", "web-1.1.0_mobile-0.3.0"];
    expect(releaseHolding("web", v("1.0.0"), tags)).toBe("web-1.0.0_mobile-0.3.0");
    expect(releaseHolding("mobile", v("0.3.0"), tags)).toBe("web-1.1.0_mobile-0.3.0");
  });

  it("falls back to the app's own release from before both apps were released together", () => {
    expect(releaseHolding("web", v("0.9.0"), ["v0.9.0"])).toBe("v0.9.0");
    expect(releaseHolding("mobile", v("0.1.0"), ["mobile-v0.1.0"])).toBe("mobile-v0.1.0");
  });
});

describe("the release tag", () => {
  it("names both versions, and reads them back", () => {
    expect(releaseTagOf(v("1.2.3"), v("0.4.0"))).toBe("web-1.2.3_mobile-0.4.0");
    expect(versionsOfReleaseTag("web-1.2.3_mobile-0.4.0")).toEqual({
      web: v("1.2.3"),
      mobile: v("0.4.0"),
    });
    expect(versionsOfReleaseTag("v1.2.3")).toBeNull();
    expect(versionsOfReleaseTag("web-1.2_mobile-0.4.0")).toBeNull();
  });
});
