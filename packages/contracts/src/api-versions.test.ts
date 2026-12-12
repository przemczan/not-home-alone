import { describe, expect, it } from "vitest";
import { apiVersions } from "./api-versions.ts";

describe("apiVersions", () => {
  it("names each version once", () => {
    const names = apiVersions.map((version) => version.version);
    expect(new Set(names).size).toBe(names.length);
  });

  it("keeps a deprecated version at least 12 months after its deprecation (0013)", () => {
    for (const version of apiVersions) {
      if (version.state !== "deprecated") continue;
      const earliestSunset = new Date(`${version.deprecation}T00:00:00Z`);
      earliestSunset.setUTCFullYear(earliestSunset.getUTCFullYear() + 1);
      expect(new Date(`${version.sunset}T00:00:00Z`).getTime()).toBeGreaterThanOrEqual(
        earliestSunset.getTime(),
      );
    }
  });

  it("speaks at least one version", () => {
    expect(apiVersions.some((version) => version.state === "live")).toBe(true);
  });
});
