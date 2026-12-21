import { parseArgs } from "node:util";
import { architectures, isArchitecture, type Architecture } from "./architecture.ts";

export const BUILD_USAGE =
  "Usage: node --conditions=@nothomealone/source scripts/release/build-tarball.ts --arch x64|arm64 [--arch …] [--version X.Y.Z[-pre][+build]] [--out dist/release] [--repository owner/name] [--commit <sha>] [--branch <name>] [--ffmpeg-from <folder>]";

export interface BuildArguments {
  /** Each architecture once, in the order given. */
  readonly architectures: readonly Architecture[];
  readonly version: string;
  readonly out: string;
  /**
   * The GitHub repository the release is published in, `owner/name`, written to its REPOSITORY
   * file; null for a local build, whose install can't update from Settings.
   */
  readonly repository: string | null;
  /** The full sha of the commit built, written to its COMMIT file. */
  readonly commit: string;
  /** The branch a development build is made from, written to its BRANCH file; null for a release. */
  readonly branch: string | null;
  /**
   * A folder holding an installed release's ffmpeg (`bin/ffmpeg`, …) to ship instead of building
   * one, for a build on a server with no docker; null to build it. One architecture only.
   */
  readonly ffmpegFrom: string | null;
}

export class ArgumentsError extends Error {
  override readonly name = "ArgumentsError";
}

/** A release's version: `X.Y.Z`, or a prerelease such as `1.0.0-rc.1`. */
export const RELEASE_VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/**
 * A build's version: a release's, or a development build's with build metadata after it, such as
 * `1.25.0-dev+abc1234` (scripts/release/app-versions.ts `--dev`). Only a tarball takes it: an image
 * tag can't hold `+`, so container.ts keeps to {@link RELEASE_VERSION}.
 */
export const BUILD_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/** A GitHub repository, `owner/name`, as `GITHUB_REPOSITORY` gives it. */
const REPOSITORY = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\/[A-Za-z0-9._-]+$/;

/**
 * A full commit sha, and a branch name with git's safe characters, no `..`, and no `-` or `/`
 * first. The server reads `COMMIT` and `BRANCH` back by the same patterns
 * (apps/server/src/platform/updates/release-root.ts); kept apart because a release job runs these
 * scripts with nothing installed.
 */
const COMMIT = /^[0-9a-f]{40}$/;
const BRANCH = /^(?!.*\.\.)[A-Za-z0-9._][A-Za-z0-9._/-]{0,254}$/;

export function isRepository(repository: string): boolean {
  const name = repository.slice(repository.indexOf("/") + 1);
  return REPOSITORY.test(repository) && name !== "." && name !== "..";
}

/**
 * Reads build-tarball.ts's arguments; throws an {@link ArgumentsError} saying what is wrong. The
 * repository defaults to `GITHUB_REPOSITORY`'s, given as `defaults.repository`, and the commit to
 * the checkout's HEAD, given as `defaults.commit`.
 */
export function parseBuildArguments(
  args: readonly string[],
  defaults: {
    readonly version: string;
    readonly out: string;
    readonly repository?: string | undefined;
    readonly commit: () => string;
  },
): BuildArguments {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...args],
      options: {
        arch: { type: "string", multiple: true },
        version: { type: "string" },
        out: { type: "string" },
        repository: { type: "string" },
        commit: { type: "string" },
        branch: { type: "string" },
        "ffmpeg-from": { type: "string" },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    throw new ArgumentsError(error instanceof Error ? error.message : String(error));
  }

  const given = values.arch ?? [];
  if (given.length === 0) throw new ArgumentsError("Give at least one --arch.");
  const unknown = given.filter((architecture) => !isArchitecture(architecture));
  if (unknown.length > 0) {
    throw new ArgumentsError(
      `--arch must be one of ${architectures.join(", ")}, not ${unknown.join(", ")}.`,
    );
  }
  const version = values.version ?? defaults.version;
  if (!BUILD_VERSION.test(version)) {
    throw new ArgumentsError(`"${version}" is not a version such as 1.2.3.`);
  }
  const out = values.out ?? defaults.out;
  if (out === "") throw new ArgumentsError("--out must name a folder.");
  const repository = values.repository ?? defaults.repository ?? null;
  if (repository !== null && !isRepository(repository)) {
    throw new ArgumentsError(`"${repository}" is not a repository such as owner/name.`);
  }
  const commit = values.commit ?? defaults.commit();
  if (!COMMIT.test(commit)) {
    throw new ArgumentsError(`"${commit}" is not a full commit sha of 40 lower-case hex digits.`);
  }
  const branch = values.branch ?? null;
  if (branch !== null && !BRANCH.test(branch)) {
    throw new ArgumentsError(`"${branch}" is not a branch name such as feature/week.`);
  }
  const ffmpegFrom = values["ffmpeg-from"] ?? null;
  if (ffmpegFrom === "") throw new ArgumentsError("--ffmpeg-from must name a folder.");
  const unique = [...new Set(given.filter(isArchitecture))];
  if (ffmpegFrom !== null && unique.length > 1) {
    throw new ArgumentsError("--ffmpeg-from takes one --arch: an installed ffmpeg is of one.");
  }
  return {
    architectures: unique,
    version,
    out,
    repository,
    commit,
    branch,
    ffmpegFrom,
  };
}
