import {
  RELEASE_NOTES_MAX_LENGTH,
  releaseSchema,
  releaseVersionSchema,
  type Release,
  type ReleaseCheck as ReleaseCheckAnswer,
  type ReleaseCheckFailure,
} from "@nothomealone/contracts";
import { compareVersions, isPrerelease, isVersion } from "@nothomealone/update-helper";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Clock } from "../clock.ts";
import { GITHUB_API_ORIGIN } from "../config.ts";
import type { Db } from "../database/open.ts";
import { releaseChecks } from "../database/schema.ts";
import type { Logger } from "../logger.ts";
import type { Fetch } from "./release-download.ts";

/** A check that hasn't answered in this long, headers and body together, is given up. */
export const RELEASE_CHECK_TIMEOUT_MS = 15_000;

/** The most of GitHub's answer read; a release's JSON is a few KiB, its notes at most 125,000 characters. */
export const RELEASE_ANSWER_MAX_BYTES = 1024 * 1024;

/** The most of GitHub's list of releases read: {@link RELEASE_LIST_LENGTH} releases, each with its notes. */
export const RELEASE_LIST_MAX_BYTES = 4 * 1024 * 1024;

/** How many of the newest releases the check reads while betas count. */
export const RELEASE_LIST_LENGTH = 10;

/**
 * The only headers the check sends (docs/installation/decisions/0020-release-check.md): what
 * GitHub's REST API asks of every client, and nothing about the server, such as its version, its
 * instance or a token.
 */
export const RELEASE_CHECK_HEADERS: Readonly<Record<string, string>> = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "NotHomeAlone",
};

/**
 * The tag a release is published under, whose server version is its first `X.Y.Z`: a release
 * carrying both the server and the Android app is tagged `web-X.Y.Z_mobile-X.Y.Z`; older ones were
 * tagged `vX.Y.Z`, or a bare `X.Y.Z`. A release that bumps only the app keeps the server's version,
 * so it is never newer than the server running it. A beta is tagged `vX.Y.Z-<pre-release>`, such
 * as `v1.4.0-beta.1`.
 */
const TAG =
  /^(?:v?(\d+\.\d+\.\d+)|v(\d+\.\d+\.\d+-[0-9A-Za-z.-]+)|web-(\d+\.\d+\.\d+)_mobile-\d+\.\d+\.\d+)$/;

/** The server version a release's tag names; undefined when it isn't a release's tag. */
export function versionOfTag(tag: string): string | undefined {
  const match = TAG.exec(tag);
  const version = match?.[1] ?? match?.[2] ?? match?.[3];
  // The pattern only finds the version; the schema refuses leading zeros and the like.
  return version !== undefined && releaseVersionSchema.safeParse(version).success
    ? version
    : undefined;
}

/**
 * The latest release, with the tag it is published under, which its files are downloaded by: the
 * tag no longer follows from the version alone.
 */
export interface LatestRelease extends Release {
  readonly tag: string;
}

export interface ReleaseCheckDependencies {
  readonly db: Db;
  readonly familyId: string;
  /** `owner/name` on GitHub; null where the release names none, which turns the check off. */
  readonly repository: string | null;
  /** `UPDATE_CHECK`: off, nothing asks GitHub. */
  readonly enabled: boolean;
  readonly fetch?: Fetch;
  readonly clock: Clock;
  readonly logger: Logger;
  /** GitHub's REST API by default; a local stub in the e2e tests. */
  readonly apiOrigin?: string;
  readonly timeoutMs?: number;
}

/** The release running, which the latest release is compared with. */
export interface RunningVersion {
  readonly version: string;
}

/** What Settings › Updates shows of the check. */
export interface ReleaseCheckOverview {
  /** The repository the check asks about, which the screen's one-liner names. */
  readonly repository: string | null;
  readonly check: ReleaseCheckAnswer;
  readonly latest: Release | null;
  readonly newer: boolean;
  /** Whether the latest release is older than the one running, which Settings never installs. */
  readonly older: boolean;
  readonly sameTrack: boolean;
}

/** Why a check failed, with what the log says of it. */
class CheckFailed extends Error {
  override readonly name = "CheckFailed";
  readonly failure: ReleaseCheckFailure;

  constructor(failure: ReleaseCheckFailure, message: string, options?: ErrorOptions) {
    super(message, options);
    this.failure = failure;
  }
}

type ReleaseCheckRow = typeof releaseChecks.$inferSelect;

/**
 * The release check (docs/installation/decisions/0020-release-check.md): asks GitHub's
 * latest-release API for the repository, or its newest releases while betas count, and keeps the
 * answer in `release_checks`, so Settings › Updates shows it and only that release can be
 * installed. A failed check keeps the last good answer and records when and why it failed. The timer and Check now both call {@link check}.
 */
export class ReleaseCheck {
  readonly #dependencies: ReleaseCheckDependencies;
  readonly #fetch: Fetch;
  readonly #apiOrigin: string;
  readonly #timeoutMs: number;
  /** The check running, and whether it counts betas, which a call with the other setting waits out. */
  #running: { readonly includeBetas: boolean; readonly done: Promise<void> } | undefined;

  constructor(dependencies: ReleaseCheckDependencies) {
    this.#dependencies = dependencies;
    this.#fetch = dependencies.fetch ?? fetch;
    this.#apiOrigin = dependencies.apiOrigin ?? GITHUB_API_ORIGIN;
    this.#timeoutMs = dependencies.timeoutMs ?? RELEASE_CHECK_TIMEOUT_MS;
  }

  /** Whether the check asks GitHub: on by `UPDATE_CHECK`, and with a repository to ask about. */
  get enabled(): boolean {
    return this.#dependencies.enabled && this.#dependencies.repository !== null;
  }

  /**
   * Asks GitHub for the latest release and keeps the answer, or the failure; never throws for
   * GitHub's sake. A call while one runs joins it, so the timer and Check now ask once; but one
   * made after the setting changed asks again once it ends, so the answer kept follows the setting.
   */
  check(): Promise<void> {
    const repository = this.#dependencies.repository;
    if (!this.#dependencies.enabled || repository === null) return Promise.resolve();
    const includeBetas = this.includeBetas();
    const running = this.#running;
    if (running?.includeBetas === includeBetas) return running.done;
    const done: Promise<void> = (running?.done ?? Promise.resolve())
      .then(() => this.#run(repository, includeBetas))
      .finally(() => {
        if (this.#running?.done === done) this.#running = undefined;
      });
    this.#running = { includeBetas, done };
    return done;
  }

  /** Whether betas (GitHub pre-releases) count as the latest release; off until an admin turns it on. */
  includeBetas(): boolean {
    return this.#row()?.includeBetas ?? false;
  }

  /**
   * Keeps whether betas count. Turned off, a beta the last check kept is no longer the latest at
   * once; turned on, betas count from the next check.
   */
  setIncludeBetas(includeBetas: boolean): void {
    const { db, familyId } = this.#dependencies;
    db.insert(releaseChecks)
      .values({ familyId, includeBetas })
      .onConflictDoUpdate({ target: releaseChecks.familyId, set: { includeBetas } })
      .run();
  }

  /** When the last check answered or failed; null before the first. */
  lastAttemptAt(): Date | null {
    const row = this.#row();
    const times = [row?.checkedAt, row?.failedAt].filter((time) => time instanceof Date);
    if (times.length === 0) return null;
    return new Date(Math.max(...times.map((time) => time.getTime())));
  }

  /**
   * The latest release the last good check found; null before one, when there is none, or when it
   * is a beta and betas no longer count.
   */
  latest(): LatestRelease | null {
    return latestOf(this.#row());
  }

  overview(running: RunningVersion): ReleaseCheckOverview {
    const row = this.#row();
    const latest = latestOf(row);
    const comparable = latest !== null && isVersion(running.version);
    return {
      repository: this.#dependencies.repository,
      check: {
        enabled: this.enabled,
        lastCheckedAt: row?.checkedAt?.toISOString() ?? null,
        lastFailedAt: row?.failedAt?.toISOString() ?? null,
        failure: row?.failure ?? null,
      },
      // The tag is how the server downloads the release; the screen has no use for it.
      latest: latest === null ? null : releaseOf(latest),
      // A build that isn't a release, such as one run from the repository or a development build's
      // `X.Y.Z-dev+<sha7>`, which isVersion refuses for its `+build`, is never offered one: the
      // git-mode test instances give a development build its own update source.
      newer: comparable && compareVersions(latest.version, running.version) > 0,
      older: comparable && compareVersions(latest.version, running.version) < 0,
      sameTrack: comparable && composeTrack(latest.version) === composeTrack(running.version),
    };
  }

  async #run(repository: string, includeBetas: boolean): Promise<void> {
    const { db, familyId, clock, logger } = this.#dependencies;
    let latest: LatestRelease | null;
    try {
      latest = includeBetas
        ? await this.#ask(repository, "list")
        : await this.#ask(repository, "latest");
    } catch (error) {
      const failure = error instanceof CheckFailed ? error.failure : "bad-answer";
      logger.warn({ err: error, failure, repository }, "The release check failed");
      // The last good answer stays; Settings shows when the check failed and why.
      const failed = { failedAt: clock.now(), failure };
      db.insert(releaseChecks)
        .values({ familyId, ...failed })
        .onConflictDoUpdate({ target: releaseChecks.familyId, set: failed })
        .run();
      return;
    }
    const answer = {
      latestVersion: latest?.version ?? null,
      latestTag: latest?.tag ?? null,
      latestUrl: latest?.url ?? null,
      latestNotes: latest?.notes ?? null,
      latestPublishedAt: latest === null ? null : new Date(latest.publishedAt),
      checkedAt: clock.now(),
      failedAt: null,
      failure: null,
    };
    db.insert(releaseChecks)
      .values({ familyId, ...answer })
      .onConflictDoUpdate({ target: releaseChecks.familyId, set: answer })
      .run();
    logger.info(
      { repository, includeBetas, latest: latest?.version ?? null },
      "The release check answered",
    );
  }

  /**
   * The latest release, or null when the repository has none yet; throws a {@link CheckFailed}.
   * `latest` asks GitHub's latest release, which is never a pre-release; `list` asks the newest
   * releases, betas among them, and picks the newest version.
   */
  async #ask(repository: string, ask: "latest" | "list"): Promise<LatestRelease | null> {
    const url =
      ask === "latest"
        ? new URL(`/repos/${repository}/releases/latest`, this.#apiOrigin)
        : new URL(
            `/repos/${repository}/releases?per_page=${String(RELEASE_LIST_LENGTH)}`,
            this.#apiOrigin,
          );
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new Error(`No answer within ${String(this.#timeoutMs)} ms`));
    }, this.#timeoutMs);
    try {
      let response: Response;
      try {
        response = await this.#fetch(url, {
          method: "GET",
          headers: RELEASE_CHECK_HEADERS,
          // The API answers directly; a redirect could only lead somewhere the check shouldn't go.
          redirect: "error",
          credentials: "omit",
          signal: controller.signal,
        });
      } catch (error) {
        throw new CheckFailed("network", `${url.host} couldn't be reached`, { cause: error });
      }
      if (response.status === 404) {
        // GitHub's latest release answers 404 while the repository has published no release; its
        // list answers an empty one.
        await response.body?.cancel();
        return null;
      }
      if (response.status === 403 || response.status === 429) {
        await response.body?.cancel();
        throw new CheckFailed("rate-limited", `GitHub answered ${String(response.status)}`);
      }
      if (response.status !== 200 || response.body === null) {
        await response.body?.cancel();
        throw new CheckFailed("bad-answer", `GitHub answered ${String(response.status)}`);
      }
      if (ask === "latest") {
        const text = await readCapped(response.body, RELEASE_ANSWER_MAX_BYTES, controller.signal);
        return parseRelease(text, repository);
      }
      const text = await readCapped(response.body, RELEASE_LIST_MAX_BYTES, controller.signal);
      return parseReleaseList(text, repository);
    } finally {
      clearTimeout(timer);
    }
  }

  #row(): ReleaseCheckRow | undefined {
    const { db, familyId } = this.#dependencies;
    return db.select().from(releaseChecks).where(eq(releaseChecks.familyId, familyId)).get();
  }
}

/**
 * The image tag track a version is on: `0.Y` while the major is 0, else the major, as the
 * container image is tagged and `docker compose pull` follows (docs/installation/decisions/0014-updates-screen.md).
 * A beta's image is tagged with its version alone (scripts/release/container.ts), which its
 * Compose file pins, so a beta is a track of its own that no pull leaves.
 */
export function composeTrack(version: string): string {
  if (!isVersion(version)) {
    throw new RangeError(`${String(version)} is not X.Y.Z or X.Y.Z-<pre-release>`);
  }
  if (isPrerelease(version)) return version;
  const [major = "0", minor = "0"] = version.split(".");
  return major === "0" ? `0.${minor}` : major;
}

/** The latest release the row keeps; a beta only while betas count, so turning them off hides it at once. */
function latestOf(row: ReleaseCheckRow | undefined): LatestRelease | null {
  if (
    row === undefined ||
    (!row.includeBetas &&
      row.latestVersion !== null &&
      isVersion(row.latestVersion) &&
      isPrerelease(row.latestVersion)) ||
    row.latestVersion === null ||
    row.latestUrl === null ||
    row.latestNotes === null ||
    row.latestPublishedAt === null
  ) {
    return null;
  }
  return {
    version: row.latestVersion,
    url: row.latestUrl,
    notes: row.latestNotes,
    publishedAt: row.latestPublishedAt.toISOString(),
    // A check kept before the tag was kept answered a release tagged `v<version>`, as all were then.
    tag: row.latestTag ?? `v${row.latestVersion}`,
  };
}

/** The release as the API answers it, without its tag. */
function releaseOf(latest: LatestRelease): Release {
  const { version, url, notes, publishedAt } = latest;
  return { version, url, notes, publishedAt };
}

/** Reads the body as text, refusing it past `maxBytes` or once `signal` aborts. */
async function readCapped(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
  signal: AbortSignal,
): Promise<string> {
  const reader = body.getReader();
  const aborted = Promise.withResolvers<never>();
  const onAbort = (): void => {
    aborted.reject(
      new CheckFailed("network", "The answer took too long", { cause: signal.reason }),
    );
  };
  signal.addEventListener("abort", onAbort, { once: true });
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    if (signal.aborted) onAbort();
    for (;;) {
      let chunk: Awaited<ReturnType<typeof reader.read>>;
      try {
        chunk = await Promise.race([reader.read(), aborted.promise]);
      } catch (error) {
        if (error instanceof CheckFailed) throw error;
        throw new CheckFailed("network", "The answer broke off", { cause: error });
      }
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > maxBytes) {
        throw new CheckFailed("bad-answer", `The answer is over ${String(maxBytes)} bytes`);
      }
      chunks.push(chunk.value);
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
    await reader.cancel().catch(() => undefined);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  } catch (error) {
    throw new CheckFailed("bad-answer", "The answer is not UTF-8", { cause: error });
  }
}

/** The fields of GitHub's release answer the check reads; it holds many more, which are ignored. */
const gitHubReleaseSchema = z.object({
  tag_name: z.string().regex(TAG),
  draft: z.literal(false),
  prerelease: z.boolean(),
  html_url: z.string(),
  published_at: z.iso.datetime({ offset: true }),
  body: z.string().nullable(),
});

/** What the check reads of an entry of GitHub's list first, to tell whether it is a release at all. */
const gitHubListEntrySchema = z.object({ tag_name: z.string(), draft: z.boolean() });

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new CheckFailed("bad-answer", "The answer is not JSON", { cause: error });
  }
}

/**
 * Checks GitHub's latest release strictly and makes it a {@link LatestRelease}; throws a
 * `bad-answer` {@link CheckFailed}. The latest release is never a pre-release, nor tagged as a beta.
 */
function parseRelease(text: string, repository: string): LatestRelease {
  const { release, prerelease } = releaseOfAnswer(parseJson(text), repository);
  if (prerelease) throw new CheckFailed("bad-answer", `${release.tag} is a pre-release`);
  return release;
}

/**
 * The newest version among GitHub's list of releases, newest published first, betas among them;
 * null when it holds none. A draft, or an entry whose tag isn't a release's (such as another
 * project's), is passed over; but an entry tagged as a release is checked as strictly as the
 * latest release is, and a fault in it fails the whole answer rather than leaving a release out
 * unseen. On a tie the newest published wins.
 */
function parseReleaseList(text: string, repository: string): LatestRelease | null {
  const json = parseJson(text);
  if (!Array.isArray(json)) throw new CheckFailed("bad-answer", "The answer is not a list");
  let newest: LatestRelease | null = null;
  for (const entry of json) {
    const parsed = gitHubListEntrySchema.safeParse(entry);
    if (!parsed.success) {
      throw new CheckFailed("bad-answer", `An entry is not a release: ${parsed.error.message}`);
    }
    if (parsed.data.draft || versionOfTag(parsed.data.tag_name) === undefined) continue;
    const { release } = releaseOfAnswer(entry, repository);
    if (newest === null || compareVersions(release.version, newest.version) > 0) newest = release;
  }
  return newest;
}

/**
 * Checks one of GitHub's release answers strictly and makes it a {@link LatestRelease}, saying
 * whether it is a pre-release; throws a `bad-answer` {@link CheckFailed}.
 */
function releaseOfAnswer(
  json: unknown,
  repository: string,
): { readonly release: LatestRelease; readonly prerelease: boolean } {
  const parsed = gitHubReleaseSchema.safeParse(json);
  if (!parsed.success) {
    throw new CheckFailed(
      "bad-answer",
      `The answer is not a published release: ${parsed.error.message}`,
    );
  }
  const answer = parsed.data;
  const version = versionOfTag(answer.tag_name);
  if (version === undefined) {
    throw new CheckFailed("bad-answer", `${answer.tag_name} is not a release's tag`);
  }
  if (!isReleasePage(answer.html_url, repository)) {
    throw new CheckFailed("bad-answer", `${answer.html_url} is not the repository's release page`);
  }
  const release = releaseSchema.safeParse({
    version,
    url: answer.html_url,
    notes: cutNotes(answer.body ?? ""),
    publishedAt: new Date(answer.published_at).toISOString(),
  });
  if (!release.success) {
    throw new CheckFailed("bad-answer", `The release is not valid: ${release.error.message}`);
  }
  return {
    release: { ...release.data, tag: answer.tag_name },
    // Either GitHub's flag or a beta's version makes it one.
    prerelease: answer.prerelease || isPrerelease(version),
  };
}

/**
 * Whether `url` is a page under `https://github.com/<repository>/releases/`, as parsed, so a
 * `..`, a user name or an encoded slash can't lead elsewhere. GitHub matches the owner and the
 * name whatever their case, and may answer them in another case than the release names them.
 */
function isReleasePage(url: string, repository: string): boolean {
  if (!URL.canParse(url)) return false;
  const parsed = new URL(url);
  const prefix = `/${repository}/releases/`.toLowerCase();
  return (
    parsed.href === url &&
    parsed.protocol === "https:" &&
    parsed.host === "github.com" &&
    parsed.username === "" &&
    parsed.password === "" &&
    parsed.pathname.toLowerCase().startsWith(prefix) &&
    parsed.pathname.length > prefix.length &&
    !/%2f|%5c/i.test(parsed.pathname)
  );
}

/** The notes cut to {@link RELEASE_NOTES_MAX_LENGTH}, never between a surrogate pair's halves. */
function cutNotes(notes: string): string {
  if (notes.length <= RELEASE_NOTES_MAX_LENGTH) return notes;
  const cut = notes.slice(0, RELEASE_NOTES_MAX_LENGTH);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}
