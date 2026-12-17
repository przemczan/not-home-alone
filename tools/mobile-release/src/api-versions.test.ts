import type { ApiVersion } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { ApiVersionsError, checkApiVersions, parseAppApiVersions } from "./api-versions.ts";

describe("parseAppApiVersions", () => {
  it("reads one version or several", () => {
    expect(parseAppApiVersions('val appApiVersions: List<String> = listOf("v1")\n')).toEqual([
      "v1",
    ]);
    expect(parseAppApiVersions('val appApiVersions: List<String> = listOf("v1", "v2")')).toEqual([
      "v1",
      "v2",
    ]);
  });

  it("refuses a file without the list, an empty list or a name that isn't a version", () => {
    expect(() => parseAppApiVersions("val other = 1")).toThrow(ApiVersionsError);
    expect(() => parseAppApiVersions("val appApiVersions: List<String> = listOf()")).toThrow(
      /lists no API version/,
    );
    expect(() => parseAppApiVersions('val appApiVersions: List<String> = listOf("one")')).toThrow(
      /not an API version/,
    );
  });
});

describe("checkApiVersions", () => {
  const live: ApiVersion = { version: "v1", state: "live" };
  const openApi = { v1: "v1" };

  it("passes a version the server offers", () => {
    expect(checkApiVersions(["v1"], [live], openApi)).toEqual([]);
  });

  it("passes a deprecated version, which is still served", () => {
    const deprecated: ApiVersion = {
      version: "v1",
      state: "deprecated",
      deprecation: "2027-01-01",
      sunset: "2028-01-01",
    };
    expect(checkApiVersions(["v1"], [deprecated], openApi)).toEqual([]);
  });

  it("refuses a version the contracts don't list", () => {
    expect(checkApiVersions(["v2"], [live], openApi)).toEqual([
      "The app speaks v2, which packages/contracts doesn't list",
    ]);
  });

  it("refuses a retired version", () => {
    expect(checkApiVersions(["v1"], [{ version: "v1", state: "retired" }], openApi)).toEqual([
      "The app speaks v1, which the server has retired",
    ]);
  });

  it("refuses a version without its OpenAPI file, or with another version's", () => {
    expect(checkApiVersions(["v1"], [live], {})).toEqual(["v1 has no committed OpenAPI file"]);
    expect(checkApiVersions(["v1"], [live], { v1: "v2" })).toEqual([
      `v1's OpenAPI file is of version "v2"`,
    ]);
  });
});
