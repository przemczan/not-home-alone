/** An API version's name, as its paths start with it: `v1` serves `/api/v1/...`. */
export type ApiVersionName = `v${number}`;

/** A calendar date, as `YYYY-MM-DD`. */
export type IsoDate = `${number}-${number}-${number}`;

/**
 * Where an API version stands in its lifetime (docs/architecture/decisions/0013-api-version-lifetime.md):
 * - `live`: served, with no end announced.
 * - `deprecated`: served, as the next version exists; `deprecation` is the date of the release that
 *   added it, and `sunset` the version's earliest retirement date, at least 12 months later.
 * - `retired`: no longer served; every request under it answers `api-version-retired`.
 */
export type ApiVersion =
  | { readonly version: ApiVersionName; readonly state: "live" }
  | {
      readonly version: ApiVersionName;
      readonly state: "deprecated";
      readonly deprecation: IsoDate;
      readonly sunset: IsoDate;
    }
  | { readonly version: ApiVersionName; readonly state: "retired" };

/**
 * Every API version the code knows, oldest first, as `GET /api/meta` lists them: the one place a
 * version is added, deprecated or retired.
 */
export const apiVersions: readonly ApiVersion[] = [{ version: "v1", state: "live" }];

/** Whether the server still answers the version's routes: it is live or deprecated. */
export function isSpoken(version: ApiVersion): boolean {
  return version.state !== "retired";
}
