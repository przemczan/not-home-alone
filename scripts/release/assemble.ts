// Completes a release folder after `pnpm release:build`: adds the committed OpenAPI file of every
// API version the release still serves, as `openapi-<version>.json`, and the one-line installer
// `install.sh`, then writes SHA256SUMS over every file there, the ffmpeg and zlib source tarballs
// `pnpm release:build` left too (docs/installation/decisions/0013-release-signing.md,
// docs/installation/decisions/0023-bundled-ffmpeg.md,
// docs/architecture/decisions/0015-openapi-file-published.md, docs/installation/install-script.md).
//
//   node --conditions=@nothomealone/source scripts/release/assemble.ts
//     [--repository owner/name]   (GITHUB_REPOSITORY's by default)
//     [--version X.Y.Z] [--out dist/release]
import { access, chmod, copyFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { apiVersions, isSpoken, type ApiVersion } from "@nothomealone/contracts";
import { openApiFiles } from "@nothomealone/contracts/openapi-files";
import { architectures } from "./architecture.ts";
import { ffmpegSourceTarballs } from "./ffmpeg/build.ts";
import { BOOTSTRAP_ASSET, readBootstrapTemplate, renderBootstrap } from "./bootstrap.ts";
import { writeSums } from "./checksums.ts";
import { manifestVersion } from "./json.ts";
import { loadPinnedKeys } from "./keys.ts";
import { loadPins } from "./pins.ts";
import { SIGNATURES_FILE } from "./signing.ts";
import { releaseName } from "./stage.ts";

const checkout = fileURLToPath(new URL("../../", import.meta.url));
const USAGE =
  "Usage: node --conditions=@nothomealone/source scripts/release/assemble.ts [--repository owner/name] [--version X.Y.Z] [--out dist/release]";

export class AssembleError extends Error {
  override readonly name = "AssembleError";
}

export interface OpenApiAsset {
  /** The release asset's name, `openapi-v<n>.json`. */
  readonly name: string;
  /** The committed file it is a copy of. */
  readonly source: string;
}

/**
 * The OpenAPI files a release carries: one per version that isn't retired, deprecated ones too,
 * as the server still serves them. Fails when such a version has no committed file.
 */
export function openApiAssets(
  versions: readonly ApiVersion[],
  files: Readonly<Partial<Record<string, string>>>,
): OpenApiAsset[] {
  return versions.filter(isSpoken).map(({ version }) => {
    const source = files[version];
    if (source === undefined) {
      throw new AssembleError(
        `API version ${version} is served but has no OpenAPI file in @nothomealone/contracts/openapi-files`,
      );
    }
    return { name: `openapi-${version}.json`, source };
  });
}

/** The tarballs `pnpm release:build` makes for the version, one per architecture. */
export function tarballNames(version: string): string[] {
  return architectures.map((architecture) => `${releaseName(version, architecture)}.tar.gz`);
}

/**
 * Adds the OpenAPI files and the rendered one-line installer to `out`, which must hold the
 * version's tarballs and the source tarballs its ffmpeg is built from, and writes SHA256SUMS, which
 * lists them all.
 */
export async function assembleRelease(options: {
  readonly version: string;
  readonly out: string;
  /** The source tarballs the release's ffmpeg is built from, by name, which it ships as the LGPL asks. */
  readonly sources: readonly string[];
  readonly openApi: readonly OpenApiAsset[];
  /** The one-line installer, `install.sh`, as `renderBootstrap` rendered it. */
  readonly bootstrap: string;
}): Promise<string> {
  const missing: string[] = [];
  for (const tarball of [...tarballNames(options.version), ...options.sources]) {
    try {
      await access(join(options.out, tarball));
    } catch {
      missing.push(tarball);
    }
  }
  if (missing.length > 0) {
    throw new AssembleError(
      `${options.out} lacks ${missing.join(", ")}: run pnpm release:build --version ${options.version} first`,
    );
  }
  for (const asset of options.openApi) {
    // Copied byte for byte, never generated again (architecture 0015).
    await copyFile(asset.source, join(options.out, asset.name));
    await chmod(join(options.out, asset.name), 0o644);
  }
  await writeFile(join(options.out, BOOTSTRAP_ASSET), options.bootstrap);
  await chmod(join(options.out, BOOTSTRAP_ASSET), 0o755);
  // A signature over an earlier SHA256SUMS would no longer match.
  await rm(join(options.out, SIGNATURES_FILE), { force: true });
  return writeSums(options.out);
}

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        version: { type: "string" },
        out: { type: "string", default: "dist/release" },
        repository: { type: "string" },
      },
      allowPositionals: false,
      strict: true,
    }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  // The one-line installer downloads from this repository, so a release can't be assembled without it.
  const repository = values.repository ?? process.env["GITHUB_REPOSITORY"];
  if (repository === undefined || repository === "") {
    process.stderr.write(`--repository is required when GITHUB_REPOSITORY isn't set\n${USAGE}\n`);
    return 2;
  }
  const version =
    values.version ?? (await manifestVersion(join(checkout, "package.json"), "package.json"));
  const out = resolve(checkout, values.out);
  const sums = await assembleRelease({
    version,
    out,
    sources: ffmpegSourceTarballs(await loadPins()).map((source) => source.name),
    openApi: openApiAssets(apiVersions, openApiFiles),
    bootstrap: renderBootstrap(await readBootstrapTemplate(), await loadPinnedKeys(), repository),
  });
  process.stdout.write(`Wrote ${join(out, "SHA256SUMS")}:\n${sums}`);
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = await main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
