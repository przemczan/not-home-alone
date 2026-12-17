// The API versions a build of the app speaks, and whether the server still serves each of them: a
// release that speaks a version the server no longer answers would fail on every phone.
import { type ApiVersion, isSpoken } from "@nothomealone/contracts";

/** The Kotlin file that lists the app's API versions, from the repository's root. */
export const APP_API_VERSIONS_FILE =
  "apps/mobile/shared/src/commonMain/kotlin/com/nothomealone/data/api/AppApiVersions.kt";

export class ApiVersionsError extends Error {
  override readonly name = "ApiVersionsError";
}

const DECLARATION = /val appApiVersions: List<String> = listOf\(([^)]*)\)/;
const ITEM = /^"(v\d+)"$/;

/** The versions in `val appApiVersions: List<String> = listOf("v1", "v2")`. */
export function parseAppApiVersions(kotlin: string): string[] {
  const match = DECLARATION.exec(kotlin);
  if (match === null) {
    throw new ApiVersionsError(`${APP_API_VERSIONS_FILE} doesn't declare appApiVersions`);
  }
  const items = (match[1] ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
  if (items.length === 0)
    throw new ApiVersionsError(`${APP_API_VERSIONS_FILE} lists no API version`);
  return items.map((item) => {
    const version = ITEM.exec(item)?.[1];
    if (version === undefined) {
      throw new ApiVersionsError(
        `${APP_API_VERSIONS_FILE}: ${item} is not an API version such as "v1"`,
      );
    }
    return version;
  });
}

/**
 * The problems with the app's versions: each must be one the contracts know and still speak, with
 * a committed OpenAPI file whose `info.version` is that version (undefined when there is no file).
 */
export function checkApiVersions(
  appVersions: readonly string[],
  known: readonly ApiVersion[],
  openApiInfoVersions: Record<string, string | undefined>,
): string[] {
  const problems: string[] = [];
  for (const name of appVersions) {
    const version = known.find((candidate) => candidate.version === name);
    if (version === undefined) {
      problems.push(`The app speaks ${name}, which packages/contracts doesn't list`);
      continue;
    }
    if (!isSpoken(version)) {
      problems.push(`The app speaks ${name}, which the server has retired`);
    }
    const infoVersion = openApiInfoVersions[name];
    if (infoVersion === undefined) {
      problems.push(`${name} has no committed OpenAPI file`);
    } else if (infoVersion !== name) {
      problems.push(`${name}'s OpenAPI file is of version "${infoVersion}"`);
    }
  }
  return problems;
}
