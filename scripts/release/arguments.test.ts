import { describe, expect, it } from "vitest";
import { ArgumentsError, parseBuildArguments } from "./arguments.ts";

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const defaults = { version: "0.1.0", out: "dist/release", commit: () => HEAD };

describe("parseBuildArguments", () => {
  it("takes the root version and dist/release by default, and no repository", () => {
    expect(parseBuildArguments(["--arch", "arm64"], defaults)).toEqual({
      architectures: ["arm64"],
      version: "0.1.0",
      out: "dist/release",
      repository: null,
      commit: HEAD,
      branch: null,
      ffmpegFrom: null,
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
      commit: HEAD,
      branch: null,
      ffmpegFrom: null,
    });
  });

  it("takes a development build's version, commit and branch", () => {
    const commit = "abc1234def567890abc1234def567890abc12345";
    const args = ["--arch", "x64", "--version", "1.2.3-dev+abc1234", "--commit", commit];

    expect(parseBuildArguments([...args, "--branch", "feature/week"], defaults)).toMatchObject({
      version: "1.2.3-dev+abc1234",
      commit,
      branch: "feature/week",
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
    [["--arch", "x64", "--commit", "abc1234"], /"abc1234" is not a full commit sha/],
    [["--arch", "x64", "--branch", "../main"], /is not a branch name/],
  ])("refuses %j", (args, message) => {
    expect(() => parseBuildArguments(args, defaults)).toThrow(ArgumentsError);
    expect(() => parseBuildArguments(args, defaults)).toThrow(message);
  });

  it("refuses a GITHUB_REPOSITORY that isn't owner/name", () => {
    expect(() =>
      parseBuildArguments(["--arch", "x64"], { ...defaults, repository: "https://github.com/a/b" }),
    ).toThrow(/is not a repository/);
  });

  it("takes --ffmpeg-from for one architecture, and refuses an empty folder or several", () => {
    expect(
      parseBuildArguments(["--arch", "arm64", "--ffmpeg-from", "/opt/x/ffmpeg"], defaults)
        .ffmpegFrom,
    ).toBe("/opt/x/ffmpeg");
    expect(() => parseBuildArguments(["--arch", "x64", "--ffmpeg-from", ""], defaults)).toThrow(
      ArgumentsError,
    );
    expect(() =>
      parseBuildArguments(["--arch", "x64", "--arch", "arm64", "--ffmpeg-from", "/f"], defaults),
    ).toThrow(/one --arch/);
  });
});
