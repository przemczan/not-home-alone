import { describe, expect, it } from "vitest";
import {
  ArgumentsError,
  parseBaselineArguments,
  parseDurationSeconds,
  parseHomeAssistantCheckArguments,
  parseLoadArguments,
  profiles,
} from "./arguments.ts";
import { phaseNames } from "./figures.ts";

const defaults = { familyFile: "out/family.json" };

describe("parseDurationSeconds", () => {
  it("reads seconds, minutes and hours", () => {
    expect(parseDurationSeconds("90")).toBe(90);
    expect(parseDurationSeconds("90s")).toBe(90);
    expect(parseDurationSeconds("5m")).toBe(300);
    expect(parseDurationSeconds("1.5h")).toBe(5400);
  });

  it("refuses anything else", () => {
    expect(() => parseDurationSeconds("5 minutes")).toThrow(ArgumentsError);
    expect(() => parseDurationSeconds("-1s")).toThrow(ArgumentsError);
  });
});

describe("parseLoadArguments", () => {
  it("takes the family profile by default, with the base URL's origin", () => {
    const args = parseLoadArguments(["--base-url", "http://127.0.0.1:8470/"], defaults);
    expect(args).toEqual({
      baseUrl: "http://127.0.0.1:8470",
      origin: "http://127.0.0.1:8470",
      profileName: "family",
      profile: profiles.family,
      durationSeconds: 300,
      idleSockets: 0,
      connectEverything: false,
      setupLink: undefined,
      familyFile: "out/family.json",
      reportFile: undefined,
    });
  });

  it("takes the stress profile and overrides any of its numbers", () => {
    const args = parseLoadArguments(
      [
        "--base-url",
        "http://pi.local:8470",
        "--profile",
        "stress",
        "--members",
        "12",
        "--action-interval",
        "5",
        "--duration",
        "10m",
      ],
      defaults,
    );
    expect(args.profile).toEqual({
      ...profiles.stress,
      members: 12,
      actionIntervalSeconds: 5,
    });
    expect(args.durationSeconds).toBe(600);
  });

  it("takes the origin, idle sockets, set-up link, family file and report", () => {
    const args = parseLoadArguments(
      [
        "--base-url",
        "http://127.0.0.1:18080",
        "--origin",
        "https://home.example.org",
        "--idle-sockets",
        "200",
        "--setup-link",
        "http://127.0.0.1:18080/setup#token",
        "--family-file",
        "elsewhere.json",
        "--report",
        "report.json",
      ],
      defaults,
    );
    expect(args.origin).toBe("https://home.example.org");
    expect(args.idleSockets).toBe(200);
    expect(args.setupLink).toBe("http://127.0.0.1:18080/setup#token");
    expect(args.familyFile).toBe("elsewhere.json");
    expect(args.reportFile).toBe("report.json");
  });

  it.each([
    [[], "Give --base-url."],
    [["--base-url", "pi.local"], "is not a URL"],
    [["--base-url", "ftp://pi.local"], "must be an http or https URL"],
    [["--base-url", "http://a", "--profile", "huge"], "--profile must be one of family, stress"],
    [["--base-url", "http://a", "--members", "two"], "--members must be a whole number"],
    [["--base-url", "http://a", "--lists", "0"], "--lists must be a whole number of at least 1"],
    [["--base-url", "http://a", "--action-interval", "0"], "--action-interval must be more than 0"],
    [["--base-url", "http://a", "--unknown"], "Unknown option"],
  ])("refuses %j", (args, message) => {
    expect(() => parseLoadArguments(args, defaults)).toThrow(message);
  });
});

describe("parseBaselineArguments", () => {
  const required = ["--container", "c", "--base-url", "http://127.0.0.1:18080", "--out", "o"];

  it("takes the profiles' intervals and a time scale of 1 by default", () => {
    expect(parseBaselineArguments(required)).toEqual({
      sampled: { kind: "container", name: "c" },
      baseUrl: "http://127.0.0.1:18080",
      origin: "http://127.0.0.1:18080",
      setupLink: undefined,
      out: "o",
      timeScale: 1,
      familyActionIntervalSeconds: 10,
      stressActionIntervalSeconds: 2.5,
      steps: phaseNames,
      mediaDownload: true,
      mediaTimeoutSeconds: 300,
      connectEverything: false,
    });
  });

  it("samples a process on this machine in place of a container, never both", () => {
    const common = ["--base-url", "http://127.0.0.1:8470", "--out", "out/run"];
    const ofProcess = ["--pid", "4242", "--report-directory", "reports"];
    expect(parseBaselineArguments([...common, ...ofProcess]).sampled).toEqual({
      kind: "process",
      pid: 4242,
      reportDirectory: "reports",
    });
    expect(() => parseBaselineArguments([...common, "--pid", "4242"])).toThrow(ArgumentsError);
    expect(() =>
      parseBaselineArguments([...common, ...ofProcess, "--container", "baseline"]),
    ).toThrow(ArgumentsError);
  });

  it("takes some steps, in the baseline's order, and the media step's options", () => {
    const args = parseBaselineArguments([
      ...required,
      "--steps",
      "media, stress",
      "--no-media-download",
      "--media-timeout",
      "10m",
    ]);
    expect(args.steps).toEqual(["stress", "media"]);
    expect(args.mediaDownload).toBe(false);
    expect(args.mediaTimeoutSeconds).toBe(600);
  });

  it("takes lowered rates and a shorter trial", () => {
    const args = parseBaselineArguments([
      ...required,
      "--time-scale",
      "0.1",
      "--stress-action-interval",
      "4",
    ]);
    expect(args.timeScale).toBe(0.1);
    expect(args.stressActionIntervalSeconds).toBe(4);
  });

  it.each([
    [
      ["--base-url", "http://a", "--out", "o"],
      "Give --container, or --pid and --report-directory.",
    ],
    [["--container", "c", "--out", "o"], "Give --base-url."],
    [["--container", "c", "--base-url", "http://a"], "Give --out."],
    [[...required, "--time-scale", "2"], "--time-scale must be more than 0 and at most 1"],
    [[...required, "--time-scale", "0"], "--time-scale must be more than 0 and at most 1"],
    [[...required, "--steps", "media,videos"], "--steps takes names of"],
    [[...required, "--steps", ""], "--steps takes names of"],
    [[...required, "--media-timeout", "0"], "--media-timeout must be more than 0"],
  ])("refuses %j", (args, message) => {
    expect(() => parseBaselineArguments(args)).toThrow(message);
  });
});

describe("parseHomeAssistantCheckArguments", () => {
  it("changes nothing on the instance unless asked to", () => {
    expect(parseHomeAssistantCheckArguments(["--base-url", "https://home.example.com/"])).toEqual({
      baseUrl: "https://home.example.com",
      durationSeconds: 60,
      notify: false,
      createTask: false,
    });
  });
});
