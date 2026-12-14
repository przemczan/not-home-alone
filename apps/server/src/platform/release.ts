import { existsSync, readFileSync } from "node:fs";

export interface ReleaseFiles {
  /** The `VERSION` file a release carries at its top folder (scripts/release/stage.ts). */
  readonly versionFile: string;
  /** The repository's root `package.json`, whose version stands in when run from the repository. */
  readonly packageFile: string;
}

/**
 * The server's release, as `GET /api/meta` answers it: the release's `VERSION` file, or, run from
 * the repository where there is none, the root `package.json`'s version.
 */
export function readRelease(files: ReleaseFiles): string {
  if (existsSync(files.versionFile)) {
    const release = readFileSync(files.versionFile, "utf8").trim();
    if (release === "") throw new Error(`${files.versionFile} is empty`);
    return release;
  }
  const manifest: unknown = JSON.parse(readFileSync(files.packageFile, "utf8"));
  const version =
    typeof manifest === "object" && manifest !== null && "version" in manifest
      ? manifest.version
      : undefined;
  if (typeof version !== "string" || version === "") {
    throw new Error(`${files.packageFile} has no version`);
  }
  return version;
}
