import { parseArgs } from "node:util";
import { architectures, isArchitecture, type Architecture } from "./architecture.ts";

export const BUILD_USAGE =
  "Usage: node scripts/release/build-tarball.ts --arch x64|arm64 [--arch …] [--version X.Y.Z] [--out dist/release]";

export interface BuildArguments {
  /** Each architecture once, in the order given. */
  readonly architectures: readonly Architecture[];
  readonly version: string;
  readonly out: string;
}

export class ArgumentsError extends Error {
  override readonly name = "ArgumentsError";
}

/** A release's version: `X.Y.Z`, or a prerelease such as `1.0.0-rc.1`. */
export const RELEASE_VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/** Reads build-tarball.ts's arguments; throws an {@link ArgumentsError} saying what is wrong. */
export function parseBuildArguments(
  args: readonly string[],
  defaults: { readonly version: string; readonly out: string },
): BuildArguments {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...args],
      options: {
        arch: { type: "string", multiple: true },
        version: { type: "string" },
        out: { type: "string" },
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
  return { architectures: [...new Set(given.filter(isArchitecture))], version, out };
}
