import { describe, expect, it } from "vitest";
import { ArgumentsError, parseBuildArguments } from "./arguments.ts";

const defaults = { version: "0.1.0", out: "dist/release" };

describe("parseBuildArguments", () => {
  it("takes the root version and dist/release by default", () => {
    expect(parseBuildArguments(["--arch", "arm64"], defaults)).toEqual({
      architectures: ["arm64"],
      version: "0.1.0",
      out: "dist/release",
    });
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
    });
  });

  it.each([
    [[], /at least one --arch/],
    [["--arch", "armhf"], /--arch must be one of x64, arm64, not armhf/],
    [["--arch", "x64", "--version", "v1"], /"v1" is not a version/],
    [["--arch", "x64", "--out", ""], /--out must name a folder/],
    [["--arch", "x64", "--sign"], /Unknown option '--sign'/],
    [["--arch", "x64", "extra"], /positional/],
  ])("refuses %j", (args, message) => {
    expect(() => parseBuildArguments(args, defaults)).toThrow(ArgumentsError);
    expect(() => parseBuildArguments(args, defaults)).toThrow(message);
  });
});
