import {
  RELEASE_NOTES_MAX_LENGTH,
  releaseSchema,
  releaseVersionSchema,
  type Release,
  type ReleaseCheck as ReleaseCheckAnswer,
  type ReleaseCheckFailure,
} from "@nothomealone/contracts";
import { compareVersions, isVersion } from "@nothomealone/update-helper";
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
 * so it is never newer than the server running it.
 */
const TAG = /^(?:v?(\d+\.\d+\.\d+)|web-(\d+\.\d+\.\d+)_mobile-\d+\.\d+\.\d+)$/;

/** The server version a release's tag names; undefined when it isn't a release's tag. */
export function versionOfTag(tag: string): string | undefined {
  const match = TAG.exec(tag);
  return match?.[1] ?? match?.[2];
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
 * latest-release API for the repository and keeps the answer in `release_checks`, so Settings ›
 * Updates shows it and only that release can be installed. A failed check keeps the last good
 * answer and records when and why it failed. The timer and Check now both call {@link check}.
 */
export class ReleaseCheck {
  readonly #dependencies: ReleaseCheckDependencies;
  readonly #fetch: Fetch;
  readonly #apiOrigin: string;
  readonly #timeoutMs: number;
  #running: Promise<void> | undefined;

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
   * GitHub's sake. A call while one runs joins it, so the timer and Check now ask once.
   */
  check(): Promise<void> {
    const repository = this.#dependencies.repository;
    if (!this.#dependencies.enabled || repository === null) return Promise.resolve();
    this.#running ??= this.#run(repository).finally(() => {
      this.#running = undefined;
    });
    return this.#running;
  }

  /** When the last check answered or failed; null before the first. */
  lastAttemptAt(): Date | null {
    const row = this.#row();
    const times = [row?.checkedAt, row?.failedAt].filter((time) => time instanceof Date);
    if (times.length === 0) return null;
    return new Date(Math.max(...times.map((time) => time.getTime())));
  }

  /** The latest release the last good check found; null before one, or when there is none. */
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
      // A build that isn't a release, such as one run from the repository, is never offered one.
      newer: comparable && compareVersions(latest.version, running.version) > 0,
      sameTrack: comparable && composeTrack(latest.version) === composeTrack(running.version),
    };
  }

  async #run(repository: string): Promise<void> {
    const { db, familyId, clock, logger } = this.#dependencies;
    let latest: LatestRelease | null;
    try {
      latest = await this.#ask(repository);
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
    logger.info({ repository, latest: latest?.version ?? null }, "The release check answered");
  }

  /** The latest release, or null when the repository has none yet; throws a {@link CheckFailed}. */
  async #ask(repository: string): Promise<LatestRelease | null> {
    const url = new URL(`/repos/${repository}/releases/latest`, this.#apiOrigin);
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
        // GitHub answers 404 while the repository has published no release.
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
      const text = await readCapped(response.body, controller.signal);
      return parseRelease(text, repository);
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
 */
export function composeTrack(version: string): string {
  if (!isVersion(version)) throw new RangeError(`${String(version)} is not X.Y.Z`);
  const [major = "0", minor = "0"] = version.split(".");
  return major === "0" ? `0.${minor}` : major;
}

function latestOf(row: ReleaseCheckRow | undefined): LatestRelease | null {
  if (
    row === undefined ||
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

/** Reads the body as text, refusing it past {@link RELEASE_ANSWER_MAX_BYTES} or once `signal` aborts. */
async function readCapped(body: ReadableStream<Uint8Array>, signal: AbortSignal): Promise<string> {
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
      if (length > RELEASE_ANSWER_MAX_BYTES) {
        throw new CheckFailed(
          "bad-answer",
          `The answer is over ${String(RELEASE_ANSWER_MAX_BYTES)} bytes`,
        );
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
  prerelease: z.literal(false),
  html_url: z.string(),
  published_at: z.iso.datetime({ offset: true }),
  body: z.string().nullable(),
});

/** Checks GitHub's answer strictly and makes it a {@link LatestRelease}; throws a `bad-answer` {@link CheckFailed}. */
function parseRelease(text: string, repository: string): LatestRelease {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new CheckFailed("bad-answer", "The answer is not JSON", { cause: error });
  }
  const parsed = gitHubReleaseSchema.safeParse(json);
  if (!parsed.success) {
    throw new CheckFailed(
      "bad-answer",
      `The answer is not a published release: ${parsed.error.message}`,
    );
  }
  const answer = parsed.data;
  const version = versionOfTag(answer.tag_name);
  if (version === undefined || !releaseVersionSchema.safeParse(version).success) {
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
  return { ...release.data, tag: answer.tag_name };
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
