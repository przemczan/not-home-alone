import { parseArgs } from "node:util";
import { architectures, isArchitecture, type Architecture } from "./architecture.ts";

export const BUILD_USAGE =
  "Usage: node scripts/release/build-tarball.ts --arch x64|arm64 [--arch …] [--version X.Y.Z] [--out dist/release] [--repository owner/name]";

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
}

export class ArgumentsError extends Error {
  override readonly name = "ArgumentsError";
}

/** A release's version: `X.Y.Z`, or a prerelease such as `1.0.0-rc.1`. */
export const RELEASE_VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/** A GitHub repository, `owner/name`, as `GITHUB_REPOSITORY` gives it. */
const REPOSITORY = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\/[A-Za-z0-9._-]+$/;

export function isRepository(repository: string): boolean {
  const name = repository.slice(repository.indexOf("/") + 1);
  return REPOSITORY.test(repository) && name !== "." && name !== "..";
}

/**
 * Reads build-tarball.ts's arguments; throws an {@link ArgumentsError} saying what is wrong. The
 * repository defaults to `GITHUB_REPOSITORY`'s, given as `defaults.repository`.
 */
export function parseBuildArguments(
  args: readonly string[],
  defaults: {
    readonly version: string;
    readonly out: string;
    readonly repository?: string | undefined;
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
  if (!RELEASE_VERSION.test(version)) {
    throw new ArgumentsError(`"${version}" is not a version such as 1.2.3.`);
  }
  const out = values.out ?? defaults.out;
  if (out === "") throw new ArgumentsError("--out must name a folder.");
  const repository = values.repository ?? defaults.repository ?? null;
  if (repository !== null && !isRepository(repository)) {
    throw new ArgumentsError(`"${repository}" is not a repository such as owner/name.`);
  }
  return { architectures: [...new Set(given.filter(isArchitecture))], version, out, repository };
}
