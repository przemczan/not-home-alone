import { describe, expect, it } from "vitest";
import { ArgumentsError, parseBuildArguments } from "./arguments.ts";

const defaults = { version: "0.1.0", out: "dist/release" };

describe("parseBuildArguments", () => {
  it("takes the root version and dist/release by default, and no repository", () => {
    expect(parseBuildArguments(["--arch", "arm64"], defaults)).toEqual({
      architectures: ["arm64"],
      version: "0.1.0",
      out: "dist/release",
      repository: null,
    });
  });

  it("takes the repository from --repository, else GITHUB_REPOSITORY's default", () => {
    const withEnvironment = { ...defaults, repository: "family/nothomealone" };

    expect(parseBuildArguments(["--arch", "x64"], withEnvironment).repository).toBe(
      "family/nothomealone",
    );
    expect(
      parseBuildArguments(
        ["--arch", "x64", "--repository", "Other-Owner/fork.app_1"],
        withEnvironment,
      ).repository,
    ).toBe("Other-Owner/fork.app_1");
  });

  it("takes several architectures, each once, and a version and folder", () => {
    const args = [
      "--arch",
      "x64",
      "--arch",
      "arm64",
      "--arch",
      "x64",
      "--version",
      "1.2.3-rc.1",
      "--out",
      "out",
    ];

    expect(parseBuildArguments(args, defaults)).toEqual({
      architectures: ["x64", "arm64"],
      version: "1.2.3-rc.1",
      out: "out",
      repository: null,
    });
  });

  it.each([
    [[], /at least one --arch/],
    [["--arch", "armhf"], /--arch must be one of x64, arm64, not armhf/],
    [["--arch", "x64", "--version", "v1"], /"v1" is not a version/],
    [["--arch", "x64", "--out", ""], /--out must name a folder/],
    [["--arch", "x64", "--sign"], /Unknown option '--sign'/],
    [["--arch", "x64", "extra"], /positional/],
    [["--arch", "x64", "--repository", "nothomealone"], /"nothomealone" is not a repository/],
    [["--arch", "x64", "--repository", "a/b/c"], /is not a repository such as owner\/name/],
    [["--arch", "x64", "--repository=-owner/name"], /is not a repository/],
    [["--arch", "x64", "--repository", "owner/.."], /is not a repository/],
    [["--arch", "x64", "--repository", "owner/na me"], /is not a repository/],
  ])("refuses %j", (args, message) => {
    expect(() => parseBuildArguments(args, defaults)).toThrow(ArgumentsError);
    expect(() => parseBuildArguments(args, defaults)).toThrow(message);
  });

  it("refuses a GITHUB_REPOSITORY that isn't owner/name", () => {
    expect(() =>
      parseBuildArguments(["--arch", "x64"], { ...defaults, repository: "https://github.com/a/b" }),
    ).toThrow(/is not a repository/);
  });
});
