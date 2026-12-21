import { RELEASE_NOTES_MAX_LENGTH } from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migratedDatabase, silentLogger } from "../../test-support/test-app.ts";
import type { Database } from "../database/open.ts";
import { releaseChecks } from "../database/schema.ts";
import { ensureInstanceFamily } from "../family.ts";
import {
  composeTrack,
  RELEASE_ANSWER_MAX_BYTES,
  RELEASE_LIST_MAX_BYTES,
  ReleaseCheck,
  versionOfTag,
} from "./release-check.ts";
import type { Fetch } from "./release-download.ts";

const REPOSITORY = "example/nothomealone";
const API_ORIGIN = "https://api.example.test";
const LATEST_URL = `${API_ORIGIN}/repos/${REPOSITORY}/releases/latest`;
const LIST_URL = `${API_ORIGIN}/repos/${REPOSITORY}/releases?per_page=10`;

const databases: Database[] = [];

afterEach(() => {
  for (const database of databases.splice(0)) database.sqlite.close();
});

interface Request {
  readonly url: string;
  readonly init: RequestInit | undefined;
}

/** A fetch that records each request and answers it with `answer`. */
class FakeGitHub {
  readonly requests: Request[] = [];
  answer: (request: Request) => Promise<Response> = () => Promise.resolve(releaseAnswer());

  readonly fetch: Fetch = async (input, init) => {
    const request = { url: input instanceof Request ? input.url : String(input), init };
    this.requests.push(request);
    return this.answer(request);
  };
}

/** GitHub's answer for a published release, with `fields` over its own. */
function gitHubRelease(fields: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    url: `${API_ORIGIN}/repos/${REPOSITORY}/releases/1`,
    html_url: `https://github.com/${REPOSITORY}/releases/tag/v1.3.0`,
    id: 1,
    tag_name: "v1.3.0",
    name: "1.3.0",
    draft: false,
    prerelease: false,
    created_at: "2026-02-27T11:00:00Z",
    published_at: "2026-02-27T12:00:00Z",
    assets: [],
    body: "## What's new\n\nShopping lists sort by aisle.",
    ...fields,
  };
}

function releaseAnswer(fields: Record<string, unknown> = {}, status = 200): Response {
  return Response.json(gitHubRelease(fields), { status });
}

/** GitHub's answer for a release tagged `tag`, its page and notes following the tag. */
function taggedRelease(tag: string, fields: Record<string, unknown> = {}): Record<string, unknown> {
  return gitHubRelease({
    tag_name: tag,
    html_url: `https://github.com/${REPOSITORY}/releases/tag/${tag}`,
    prerelease: tag.includes("-beta."),
    ...fields,
  });
}

/** GitHub's list of releases, newest published first. */
function listAnswer(releases: readonly unknown[]): Response {
  return Response.json(releases);
}

interface Setup {
  readonly database: Database;
  readonly check: ReleaseCheck;
  readonly github: FakeGitHub;
  readonly clock: FakeClock;
}

function setup(
  options: { readonly enabled?: boolean; readonly repository?: string | null } = {},
): Setup {
  const database = migratedDatabase();
  databases.push(database);
  const github = new FakeGitHub();
  const clock = new FakeClock();
  const check = new ReleaseCheck({
    db: database.db,
    familyId: ensureInstanceFamily(database.db),
    repository: options.repository === undefined ? REPOSITORY : options.repository,
    enabled: options.enabled ?? true,
    fetch: github.fetch,
    clock,
    logger: silentLogger,
    apiOrigin: API_ORIGIN,
    timeoutMs: 100,
  });
  return { database, check, github, clock };
}

/** {@link setup} with betas counting. */
function betasSetup(): Setup {
  const fixture = setup();
  fixture.check.setIncludeBetas(true);
  return fixture;
}

const release130 = {
  version: "1.3.0",
  url: `https://github.com/${REPOSITORY}/releases/tag/v1.3.0`,
  notes: "## What's new\n\nShopping lists sort by aisle.",
  publishedAt: "2026-02-27T12:00:00.000Z",
};

const latest130 = { ...release130, tag: "v1.3.0" };

describe("the release check", () => {
  it("asks the latest-release API with only the fixed headers", async () => {
    const { check, github, clock } = setup();

    await check.check();

    expect(github.requests).toHaveLength(1);
    const [request] = github.requests;
    expect(request?.url).toBe(LATEST_URL);
    expect(request?.init?.method).toBe("GET");
    expect(request?.init?.headers).toEqual({
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "NotHomeAlone",
    });
    expect(request?.init?.redirect).toBe("error");
    expect(request?.init?.body).toBeUndefined();
    expect(request?.init?.signal).toBeInstanceOf(AbortSignal);
    expect(check.latest()).toEqual(latest130);
    expect(check.lastAttemptAt()).toEqual(clock.now());
  });

  it.each(["v1.3.0", "1.3.0", "web-1.3.0_mobile-0.4.0"])(
    "reads the tag %s as 1.3.0, and keeps it",
    async (tag) => {
      const { check, github } = setup();
      github.answer = () => Promise.resolve(releaseAnswer({ tag_name: tag }));

      await check.check();

      expect(check.latest()).toMatchObject({ version: "1.3.0", tag });
    },
  );

  it("answers the screen the release without its tag", async () => {
    const { check, github } = setup();
    github.answer = () => Promise.resolve(releaseAnswer({ tag_name: "web-1.3.0_mobile-0.4.0" }));

    await check.check();

    expect(check.overview({ version: "1.2.0" }).latest).toEqual(release130);
  });

  it("downloads a check kept before the tag was by the tag v<version>", async () => {
    const { database, check } = setup();
    await check.check();
    database.db.update(releaseChecks).set({ latestTag: null }).run();

    expect(check.latest()).toEqual(latest130);
  });

  it("keeps no release when GitHub has none yet", async () => {
    const { check, github } = setup();
    await check.check();
    github.answer = () => Promise.resolve(Response.json({ message: "Not Found" }, { status: 404 }));

    await check.check();

    expect(check.latest()).toBeNull();
    expect(check.overview({ version: "1.2.0" }).check).toMatchObject({
      lastCheckedAt: expect.any(String),
      failure: null,
    });
  });

  it("keeps an empty body as no notes, and cuts long notes", async () => {
    const { check, github } = setup();
    github.answer = () => Promise.resolve(releaseAnswer({ body: null }));
    await check.check();
    expect(check.latest()?.notes).toBe("");

    github.answer = () =>
      Promise.resolve(releaseAnswer({ body: "x".repeat(RELEASE_NOTES_MAX_LENGTH - 1) + "😀" }));
    await check.check();
    // The emoji's second half would pass the cap: neither half is kept.
    expect(check.latest()?.notes).toBe("x".repeat(RELEASE_NOTES_MAX_LENGTH - 1));
  });

  it.each([
    ["a draft", { draft: true }],
    ["a prerelease", { prerelease: true }],
    [
      "a beta's tag",
      {
        tag_name: "v1.4.0-beta.1",
        html_url: `https://github.com/${REPOSITORY}/releases/tag/v1.4.0-beta.1`,
      },
    ],
    [
      "a beta's tag marked a pre-release",
      {
        tag_name: "v1.4.0-beta.1",
        prerelease: true,
        html_url: `https://github.com/${REPOSITORY}/releases/tag/v1.4.0-beta.1`,
      },
    ],
    ["a tag that isn't a version", { tag_name: "v1.3" }],
    ["a tag with leading zeros", { tag_name: "v1.03.0" }],
    ["a tag with a suffix", { tag_name: "v1.3.0-rc.1" }],
    ["a tag naming only the app", { tag_name: "mobile-0.4.0" }],
    ["a combined tag missing the app's version", { tag_name: "web-1.3.0_mobile-" }],
    ["a combined tag with a v", { tag_name: "web-v1.3.0_mobile-0.4.0" }],
    ["a combined tag with leading zeros", { tag_name: "web-1.03.0_mobile-0.4.0" }],
    [
      "another repository's page",
      { html_url: "https://github.com/someone/else/releases/tag/v1.3.0" },
    ],
    [
      "a page off GitHub",
      { html_url: `https://github.example.org/${REPOSITORY}/releases/tag/v1.3.0` },
    ],
    ["a page over http", { html_url: `http://github.com/${REPOSITORY}/releases/tag/v1.3.0` }],
    [
      "a page leaving the releases",
      { html_url: `https://github.com/${REPOSITORY}/releases/../../x` },
    ],
    [
      "a page with an encoded slash",
      { html_url: `https://github.com/${REPOSITORY}/releases/%2F..%2Fx` },
    ],
    ["a page with a user name", { html_url: `https://a@github.com/${REPOSITORY}/releases/tag/v1` }],
    ["no publication time", { published_at: null }],
    ["a body that isn't text", { body: 42 }],
  ])("refuses %s as a bad answer", async (_name, fields) => {
    const { check, github } = setup();
    github.answer = () => Promise.resolve(releaseAnswer(fields));

    await check.check();

    expect(check.latest()).toBeNull();
    expect(check.overview({ version: "1.2.0" }).check.failure).toBe("bad-answer");
  });

  it("reads the release page whatever the case GitHub answers the repository in", async () => {
    const { check, github } = setup();
    const url = "https://github.com/Example/NotHomeAlone/releases/tag/v1.3.0";
    github.answer = () => Promise.resolve(releaseAnswer({ html_url: url }));

    await check.check();

    expect(check.latest()?.url).toBe(url);
  });

  it("refuses an answer that isn't JSON", async () => {
    const { check, github } = setup();
    github.answer = () => Promise.resolve(new Response("<html>", { status: 200 }));

    await check.check();

    expect(check.overview({ version: "1.2.0" }).check.failure).toBe("bad-answer");
  });

  it("refuses an answer over 1 MiB, however it is sent", async () => {
    const { check, github } = setup();
    const padded = JSON.stringify(gitHubRelease()).replace(
      "{",
      `{${" ".repeat(RELEASE_ANSWER_MAX_BYTES)}`,
    );
    github.answer = () =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              const bytes = new TextEncoder().encode(padded);
              for (let offset = 0; offset < bytes.length; offset += 64 * 1024) {
                controller.enqueue(bytes.slice(offset, offset + 64 * 1024));
              }
              controller.close();
            },
          }),
        ),
      );

    await check.check();

    expect(check.latest()).toBeNull();
    expect(check.overview({ version: "1.2.0" }).check.failure).toBe("bad-answer");
  });

  it("refuses to follow a redirect", async () => {
    const { check, github } = setup();
    // As fetch does under `redirect: "error"`.
    github.answer = ({ init }) =>
      init?.redirect === "error"
        ? Promise.reject(new TypeError("fetch failed", { cause: new Error("unexpected redirect") }))
        : Promise.resolve(releaseAnswer());

    await check.check();

    expect(check.latest()).toBeNull();
    expect(check.overview({ version: "1.2.0" }).check.failure).toBe("network");
  });

  it("refuses a redirect answered as it is", async () => {
    const { check, github } = setup();
    github.answer = () =>
      Promise.resolve(
        new Response(null, { status: 302, headers: { location: "https://example.org/" } }),
      );

    await check.check();

    expect(check.overview({ version: "1.2.0" }).check.failure).toBe("bad-answer");
  });

  it.each([403, 429])("counts %i as rate-limited", async (status) => {
    const { check, github } = setup();
    github.answer = () =>
      Promise.resolve(Response.json({ message: "API rate limit exceeded" }, { status }));

    await check.check();

    expect(check.overview({ version: "1.2.0" }).check.failure).toBe("rate-limited");
  });

  it("gives up on an answer that doesn't come", async () => {
    const { check, github } = setup();
    github.answer = ({ init }) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason);
        });
      });

    await check.check();

    expect(check.overview({ version: "1.2.0" }).check.failure).toBe("network");
  });

  it("gives up on a body that stops coming", async () => {
    const { check, github } = setup();
    github.answer = () =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode("{"));
            },
          }),
        ),
      );

    await check.check();

    expect(check.overview({ version: "1.2.0" }).check.failure).toBe("network");
  });

  it("keeps the last good answer through a failure, then clears the failure", async () => {
    const { check, github, clock } = setup();
    await check.check();
    const checkedAt = clock.now().toISOString();
    clock.advance({ minutes: 60 });
    github.answer = () => Promise.reject(new TypeError("fetch failed"));

    await check.check();

    expect(check.latest()).toEqual(latest130);
    expect(check.overview({ version: "1.2.0" }).check).toEqual({
      enabled: true,
      lastCheckedAt: checkedAt,
      lastFailedAt: clock.now().toISOString(),
      failure: "network",
    });
    expect(check.lastAttemptAt()).toEqual(clock.now());

    clock.advance({ minutes: 60 });
    github.answer = () => Promise.resolve(releaseAnswer({ tag_name: "v1.4.0" }));
    await check.check();

    expect(check.latest()?.version).toBe("1.4.0");
    expect(check.overview({ version: "1.2.0" }).check).toEqual({
      enabled: true,
      lastCheckedAt: clock.now().toISOString(),
      lastFailedAt: null,
      failure: null,
    });
  });

  it("records a failure before any good answer", async () => {
    const { check, github, clock } = setup();
    github.answer = () => Promise.reject(new TypeError("fetch failed"));

    await check.check();

    expect(check.latest()).toBeNull();
    expect(check.lastAttemptAt()).toEqual(clock.now());
    expect(check.overview({ version: "1.2.0" }).check.lastCheckedAt).toBeNull();
  });

  it("joins a check already running", async () => {
    const { check, github } = setup();
    const answered = Promise.withResolvers<Response>();
    github.answer = () => answered.promise;

    const first = check.check();
    const second = check.check();
    answered.resolve(releaseAnswer());
    await Promise.all([first, second]);

    expect(github.requests).toHaveLength(1);
    await check.check();
    expect(github.requests).toHaveLength(2);
  });

  it.each([
    ["off", { enabled: false }, REPOSITORY],
    ["without a repository", { repository: null }, null],
  ])("never asks GitHub %s", async (_name, options, repository) => {
    const { check, github } = setup(options);

    await check.check();

    expect(github.requests).toEqual([]);
    expect(check.enabled).toBe(false);
    expect(check.lastAttemptAt()).toBeNull();
    expect(check.overview({ version: "1.2.0" })).toEqual({
      repository,
      check: { enabled: false, lastCheckedAt: null, lastFailedAt: null, failure: null },
      latest: null,
      newer: false,
      older: false,
      sameTrack: false,
    });
  });
});

describe("the release check counting betas", () => {
  it("is off by default, and keeps the setting", () => {
    const { check } = setup();
    expect(check.includeBetas()).toBe(false);

    check.setIncludeBetas(true);
    expect(check.includeBetas()).toBe(true);
    check.setIncludeBetas(false);
    expect(check.includeBetas()).toBe(false);
  });

  it("asks the list of the newest releases", async () => {
    const { check, github } = betasSetup();
    github.answer = () => Promise.resolve(listAnswer([taggedRelease("v1.3.0")]));

    await check.check();

    expect(github.requests.map((request) => request.url)).toEqual([LIST_URL]);
    expect(github.requests[0]?.init?.headers).toEqual({
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "NotHomeAlone",
    });
    expect(check.latest()).toEqual(latest130);
  });

  it("picks the newest beta over an older release", async () => {
    const { check, github } = betasSetup();
    github.answer = () =>
      Promise.resolve(
        listAnswer([
          taggedRelease("v1.4.0-beta.2"),
          taggedRelease("v1.4.0-beta.1"),
          taggedRelease("web-1.3.0_mobile-1.2.0"),
        ]),
      );

    await check.check();

    expect(check.latest()).toMatchObject({
      version: "1.4.0-beta.2",
      tag: "v1.4.0-beta.2",
      url: `https://github.com/${REPOSITORY}/releases/tag/v1.4.0-beta.2`,
    });
  });

  it("picks a release over its betas, whatever order they were published in", async () => {
    const { check, github } = betasSetup();
    github.answer = () =>
      Promise.resolve(
        listAnswer([taggedRelease("v1.4.0-beta.2"), taggedRelease("web-1.4.0_mobile-1.3.0")]),
      );

    await check.check();

    expect(check.latest()).toMatchObject({ version: "1.4.0", tag: "web-1.4.0_mobile-1.3.0" });
  });

  it("keeps the newest published of two releases of one version", async () => {
    const { check, github } = betasSetup();
    github.answer = () =>
      Promise.resolve(
        listAnswer([taggedRelease("web-1.3.0_mobile-1.2.1"), taggedRelease("v1.3.0")]),
      );

    await check.check();

    expect(check.latest()?.tag).toBe("web-1.3.0_mobile-1.2.1");
  });

  it("passes over drafts and tags that aren't a release's", async () => {
    const { check, github } = betasSetup();
    github.answer = () =>
      Promise.resolve(
        listAnswer([
          taggedRelease("v1.5.0", { draft: true }),
          taggedRelease("mobile-1.4.0"),
          taggedRelease("v1.4.0-beta.01"),
          taggedRelease("v1.3.0"),
        ]),
      );

    await check.check();

    expect(check.latest()).toEqual(latest130);
  });

  it("keeps no release when the list is empty", async () => {
    const { check, github } = betasSetup();
    await check.check();
    github.answer = () => Promise.resolve(listAnswer([]));

    await check.check();

    expect(check.latest()).toBeNull();
    expect(check.overview({ version: "1.2.0" }).check.failure).toBeNull();
  });

  it.each([
    ["an answer that isn't a list", () => releaseAnswer()],
    [
      "a release's entry on another repository's page",
      () =>
        listAnswer([
          taggedRelease("v1.4.0-beta.1", {
            html_url: "https://github.com/someone/else/releases/tag/v1.4.0-beta.1",
          }),
        ]),
    ],
    [
      "a release's entry with no publication time",
      () => listAnswer([taggedRelease("v1.3.0"), taggedRelease("v1.2.0", { published_at: null })]),
    ],
    ["an entry that isn't a release", () => listAnswer([taggedRelease("v1.3.0"), 42])],
  ])("refuses %s as a bad answer", async (_name, answer) => {
    const { check, github } = betasSetup();
    github.answer = () => Promise.resolve(answer());

    await check.check();

    expect(check.latest()).toBeNull();
    expect(check.overview({ version: "1.2.0" }).check.failure).toBe("bad-answer");
  });

  it("reads a list of 10 releases with notes as long as GitHub takes, past 1 MiB", async () => {
    const { check, github } = betasSetup();
    const notes = "x".repeat(125_000);
    github.answer = () =>
      Promise.resolve(
        listAnswer(
          Array.from({ length: 10 }, (_, index) =>
            taggedRelease(`v1.3.${String(9 - index)}`, { body: notes }),
          ),
        ),
      );

    await check.check();

    expect(check.latest()?.version).toBe("1.3.9");
  });

  it("refuses a list over 4 MiB", async () => {
    const { check, github } = betasSetup();
    github.answer = () =>
      Promise.resolve(
        new Response(`[${" ".repeat(RELEASE_LIST_MAX_BYTES)}${JSON.stringify(gitHubRelease())}]`),
      );

    await check.check();

    expect(check.overview({ version: "1.2.0" }).check.failure).toBe("bad-answer");
  });

  it("stops offering a beta it kept once betas no longer count", async () => {
    const { check, github } = betasSetup();
    github.answer = () => Promise.resolve(listAnswer([taggedRelease("v1.4.0-beta.1")]));
    await check.check();
    expect(check.overview({ version: "1.3.0" })).toMatchObject({
      latest: { version: "1.4.0-beta.1" },
      newer: true,
    });

    check.setIncludeBetas(false);

    expect(check.latest()).toBeNull();
    expect(check.overview({ version: "1.3.0" })).toMatchObject({ latest: null, newer: false });
    check.setIncludeBetas(true);
    expect(check.latest()?.version).toBe("1.4.0-beta.1");
  });

  it("keeps offering a release it kept once betas no longer count", async () => {
    const { check, github } = betasSetup();
    github.answer = () => Promise.resolve(listAnswer([taggedRelease("v1.3.0")]));
    await check.check();

    check.setIncludeBetas(false);

    expect(check.latest()).toEqual(latest130);
  });

  it("asks again once a check running with the other setting ends", async () => {
    const { check, github } = setup();
    const answered = Promise.withResolvers<Response>();
    github.answer = () => answered.promise;
    const first = check.check();
    check.setIncludeBetas(true);

    const second = check.check();
    github.answer = () => Promise.resolve(listAnswer([taggedRelease("v1.4.0-beta.1")]));
    answered.resolve(releaseAnswer());
    await Promise.all([first, second]);

    expect(github.requests.map((request) => request.url)).toEqual([LATEST_URL, LIST_URL]);
    expect(check.latest()?.version).toBe("1.4.0-beta.1");
  });

  it.each([
    ["1.4.0-beta.1", "1.4.0-beta.2", true, false],
    ["1.4.0-beta.1", "1.4.0", true, false],
    ["1.4.0-beta.2", "1.4.0-beta.1", false, false],
    ["1.4.0-beta.1", "1.3.9", false, false],
    ["1.3.0", "1.4.0-beta.1", true, false],
  ])("compares %s running with %s", async (running, latest, newer, sameTrack) => {
    const { check, github } = betasSetup();
    github.answer = () => Promise.resolve(listAnswer([taggedRelease(`v${latest}`)]));
    await check.check();

    expect(check.overview({ version: running })).toMatchObject({
      latest: { version: latest },
      newer,
      sameTrack,
    });
  });
});

describe("the overview", () => {
  it.each([
    ["1.2.0", "1.3.0", true, true],
    ["1.3.0", "1.3.0", false, true],
    ["1.4.0", "1.3.0", false, true],
    ["0.9.0", "1.3.0", true, false],
    ["0.4.2", "0.4.3", true, true],
    ["0.4.2", "0.5.0", true, false],
    ["dev", "1.3.0", false, false],
  ])("compares %s running with %s", async (running, latest, newer, sameTrack) => {
    const { check, github } = setup();
    github.answer = () => Promise.resolve(releaseAnswer({ tag_name: `v${latest}` }));
    await check.check();

    expect(check.overview({ version: running })).toMatchObject({ newer, sameTrack });
  });

  it.each([
    ["1.3.0", "web-1.3.0_mobile-0.5.0", false],
    ["1.2.0", "web-1.3.0_mobile-0.4.0", true],
    ["1.4.0", "web-1.3.0_mobile-0.9.0", false],
  ])(
    "compares %s running with the release %s by the server's version",
    async (running, tag, newer) => {
      const { check, github } = setup();
      github.answer = () => Promise.resolve(releaseAnswer({ tag_name: tag }));
      await check.check();

      expect(check.overview({ version: running }).newer).toBe(newer);
    },
  );

  it.each([
    ["1.4.0-beta.1", "1.3.0", true],
    ["1.3.0", "1.4.0", false],
  ])(
    "says whether, with %s running, the latest release %s is older",
    async (running, latest, older) => {
      const { check, github } = setup();
      github.answer = () => Promise.resolve(releaseAnswer({ tag_name: `v${latest}` }));
      await check.check();

      expect(check.overview({ version: running })).toMatchObject({ newer: !older, older });
    },
  );
});

describe("versionOfTag", () => {
  it.each([
    ["v1.2.3", "1.2.3"],
    ["1.2.3", "1.2.3"],
    ["web-1.2.3_mobile-0.4.0", "1.2.3"],
    ["mobile-0.4.0", undefined],
    ["web-1.2.3", undefined],
    ["v1.2.3_mobile-0.4.0", undefined],
    ["v1.4.0-beta.1", "1.4.0-beta.1"],
    ["v1.4.0-rc.1", "1.4.0-rc.1"],
    ["1.4.0-beta.1", undefined],
    ["v1.4.0-beta.01", undefined],
    ["v1.4.0-", undefined],
    ["v1.4.0-beta..1", undefined],
    ["v1.03.0", undefined],
    ["web-1.4.0-beta.1_mobile-0.4.0", undefined],
  ])("reads %s as %s", (tag, version) => {
    expect(versionOfTag(tag)).toBe(version);
  });
});

describe("composeTrack", () => {
  it.each([
    ["0.4.2", "0.4"],
    ["0.12.0", "0.12"],
    ["1.0.0", "1"],
    ["12.3.4", "12"],
    ["1.4.0-beta.1", "1.4.0-beta.1"],
    ["0.5.0-beta.2", "0.5.0-beta.2"],
  ])("puts %s on %s", (version, track) => {
    expect(composeTrack(version)).toBe(track);
  });

  it("refuses a version that isn't X.Y.Z", () => {
    expect(() => composeTrack("1.2")).toThrow(RangeError);
    expect(() => composeTrack("1.2.0-beta.01")).toThrow(RangeError);
  });
});
