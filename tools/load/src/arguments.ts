import { parseArgs } from "node:util";
import { isPhaseName, phaseNames, type PhaseName } from "./figures.ts";

export class ArgumentsError extends Error {
  override readonly name = "ArgumentsError";
}

/** How many members act and how often; the family's seed comes with it. */
export interface LoadProfile {
  /** Members who sign in and act: the first two Parents, the rest Children. */
  readonly members: number;
  readonly socketsPerMember: number;
  readonly lists: number;
  readonly itemsPerList: number;
  /** Each member's mean time between actions, in seconds. */
  readonly actionIntervalSeconds: number;
}

export const profiles = {
  /** A family of six with two screens each, each member acting every 10 s. */
  family: {
    members: 6,
    socketsPerMember: 2,
    lists: 3,
    itemsPerList: 40,
    actionIntervalSeconds: 10,
  },
  /**
   * Well past a family: twenty members with three screens each, acting every 2.5 s. Each screen
   * refetches on every event, so 8 writes a second is close to the most the API's limit of 600
   * requests a minute for a session allows.
   */
  stress: {
    members: 20,
    socketsPerMember: 3,
    lists: 3,
    itemsPerList: 40,
    actionIntervalSeconds: 2.5,
  },
} as const satisfies Record<string, LoadProfile>;

export type ProfileName = keyof typeof profiles;

export function isProfileName(name: string): name is ProfileName {
  return Object.hasOwn(profiles, name);
}

export interface LoadArguments {
  readonly baseUrl: string;
  /** The `Origin` the instance expects, its `PUBLIC_ORIGIN`; the base URL's origin by default. */
  readonly origin: string;
  readonly profileName: ProfileName;
  readonly profile: LoadProfile;
  readonly durationSeconds: number;
  /** Sockets opened on the admin's session that only listen, for the cost of one socket. */
  readonly idleSockets: number;
  /** Whether everything a family may connect is connected and used beside the load. */
  readonly connectEverything: boolean;
  /** The first admin's set-up link, needed only while the family file doesn't exist yet. */
  readonly setupLink: string | undefined;
  readonly familyFile: string;
  /** Where the run's report goes as JSON, besides stdout. */
  readonly reportFile: string | undefined;
}

export const LOAD_USAGE = `Usage: node --conditions=@nothomealone/source tools/load/src/family-load.ts --base-url URL [options]

  --base-url URL            the instance, such as http://127.0.0.1:8470
  --origin URL              its PUBLIC_ORIGIN, if not the base URL's origin
  --profile family|stress   the defaults below (family)
  --members N               members who act (family 6, stress 20)
  --sockets-per-member N    live-update sockets each opens (family 2, stress 3)
  --lists N                 shared lists seeded (3)
  --items-per-list N        items seeded on each list (40)
  --action-interval S       each member's mean seconds between actions (family 10, stress 2.5)
  --duration D              how long to run, as 90s, 5m or 1h (5m)
  --idle-sockets N          extra sockets on the admin's session that only listen (0)
  --connect-everything      connect apps, assistants, webhooks and an AI provider, and use them
  --setup-link URL          the first admin's set-up link, to seed an empty instance
  --family-file PATH        the seeded family's members and lists (tools/load/out/family.json)
  --report PATH             also write the report there as JSON`;

const DURATION = /^(\d+(?:\.\d+)?)(s|m|h)?$/;
const UNIT_SECONDS: Readonly<Record<string, number>> = { s: 1, m: 60, h: 3600 };

/** Reads a duration such as `90`, `90s`, `5m` or `1.5h`, in seconds. */
export function parseDurationSeconds(text: string): number {
  const match = DURATION.exec(text.trim());
  const unitSeconds = UNIT_SECONDS[match?.[2] ?? "s"];
  if (match === null || unitSeconds === undefined) {
    throw new ArgumentsError(`"${text}" is not a duration such as 90s or 5m.`);
  }
  return Number(match[1]) * unitSeconds;
}

function wholeNumber(name: string, text: string | undefined, minimum: number): number | undefined {
  if (text === undefined) return undefined;
  if (!/^\d+$/.test(text) || Number(text) < minimum) {
    throw new ArgumentsError(`--${name} must be a whole number of at least ${String(minimum)}.`);
  }
  return Number(text);
}

function positiveSeconds(name: string, text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const seconds = parseDurationSeconds(text);
  if (seconds <= 0) throw new ArgumentsError(`--${name} must be more than 0.`);
  return seconds;
}

function httpOrigin(name: string, text: string): URL {
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new ArgumentsError(`--${name} "${text}" is not a URL.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ArgumentsError(`--${name} must be an http or https URL.`);
  }
  return url;
}

/** What the sampler reads: a running container through `podman exec`, or a process here. */
export type SampledArguments =
  | { readonly kind: "container"; readonly name: string }
  | { readonly kind: "process"; readonly pid: number; readonly reportDirectory: string };

export interface BaselineArguments {
  readonly sampled: SampledArguments;
  readonly baseUrl: string;
  readonly origin: string;
  readonly setupLink: string | undefined;
  /** The run's folder, for its samples, load reports, family and figures. */
  readonly out: string;
  /** Multiplies every step's length; below 1 for a quick trial whose figures don't count. */
  readonly timeScale: number;
  readonly familyActionIntervalSeconds: number;
  readonly stressActionIntervalSeconds: number;
  /** The steps to run, in the baseline's order; every one by default. */
  readonly steps: readonly PhaseName[];
  /** Whether the media step downloads its pinned samples; off, the committed small files stand in. */
  readonly mediaDownload: boolean;
  /** The most one media file may take from its post until its copies are served. */
  readonly mediaTimeoutSeconds: number;
  /** Whether everything a family may connect is connected once the family is seeded. */
  readonly connectEverything: boolean;
}

/** The media step's default wait for one file's copies: a 4K video under emulation is slow. */
const MEDIA_TIMEOUT_SECONDS = 300;

/** Reads `--steps a,b`: known names, each once, put in the baseline's order. */
function parseSteps(text: string | undefined): readonly PhaseName[] {
  if (text === undefined) return phaseNames;
  const names = text.split(",").map((name) => name.trim());
  const unknown = names.filter((name) => !isPhaseName(name));
  if (unknown.length > 0) {
    throw new ArgumentsError(
      `--steps takes names of ${phaseNames.join(", ")}, comma-separated, not ${unknown.join(", ") || text}.`,
    );
  }
  return phaseNames.filter((name) => names.includes(name));
}

export const BASELINE_USAGE = `Usage: node --conditions=@nothomealone/source tools/load/src/baseline.ts (--container NAME | --pid PID --report-directory DIR) --base-url URL --out DIR [options]

  --container NAME           the running container, sampled through podman exec
  --pid PID                  or the server's process on this machine, sampled through /proc
  --report-directory DIR     where that process writes its diagnostic reports on SIGUSR2
  --base-url URL             where the host reaches its server, such as http://127.0.0.1:18080
  --origin URL               the server's PUBLIC_ORIGIN, if not the base URL's origin
  --setup-link URL           the first admin's set-up link, to seed the empty instance
  --out DIR                  the run's folder
  --time-scale X             multiplies every step's length (1); below 1 only for a trial
  --family-action-interval S each member's mean seconds between actions in the family load (10)
  --stress-action-interval S the same in the stress load (2.5)
  --steps A,B                only these steps, in the baseline's order, such as media (all):
                             ${phaseNames.join(", ")}
  --no-media-download        send the committed small media files, not the pinned downloads
  --media-timeout S          the most one media file may take to get its copies (5m)
  --connect-everything       connect apps, assistants, webhooks and an AI provider once the
                             family is seeded, and use them beside its loads`;

function parseSampled(values: {
  readonly container?: string | undefined;
  readonly pid?: string | undefined;
  readonly "report-directory"?: string | undefined;
}): SampledArguments {
  const pid = wholeNumber("pid", values.pid, 1);
  const reportDirectory = values["report-directory"];
  if (values.container) {
    if (pid !== undefined || reportDirectory !== undefined) {
      throw new ArgumentsError("Give --container, or --pid and --report-directory, not both.");
    }
    return { kind: "container", name: values.container };
  }
  if (pid === undefined || !reportDirectory) {
    throw new ArgumentsError("Give --container, or --pid and --report-directory.");
  }
  return { kind: "process", pid, reportDirectory };
}

/** Reads baseline.ts's arguments; throws an {@link ArgumentsError} saying what is wrong. */
export function parseBaselineArguments(args: readonly string[]): BaselineArguments {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...args],
      options: {
        container: { type: "string" },
        pid: { type: "string" },
        "report-directory": { type: "string" },
        "base-url": { type: "string" },
        origin: { type: "string" },
        "setup-link": { type: "string" },
        out: { type: "string" },
        "time-scale": { type: "string" },
        "family-action-interval": { type: "string" },
        "stress-action-interval": { type: "string" },
        steps: { type: "string" },
        "no-media-download": { type: "boolean" },
        "media-timeout": { type: "string" },
        "connect-everything": { type: "boolean" },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    throw new ArgumentsError(error instanceof Error ? error.message : String(error));
  }
  const sampled = parseSampled(values);
  if (values["base-url"] === undefined) throw new ArgumentsError("Give --base-url.");
  if (values.out === undefined || values.out === "") throw new ArgumentsError("Give --out.");
  const baseUrl = httpOrigin("base-url", values["base-url"]);
  const timeScale = Number(values["time-scale"] ?? "1");
  if (!Number.isFinite(timeScale) || timeScale <= 0 || timeScale > 1) {
    throw new ArgumentsError("--time-scale must be more than 0 and at most 1.");
  }
  return {
    sampled,
    baseUrl: baseUrl.origin,
    origin:
      values.origin === undefined ? baseUrl.origin : httpOrigin("origin", values.origin).origin,
    setupLink: values["setup-link"],
    out: values.out,
    timeScale,
    familyActionIntervalSeconds:
      positiveSeconds("family-action-interval", values["family-action-interval"]) ??
      profiles.family.actionIntervalSeconds,
    stressActionIntervalSeconds:
      positiveSeconds("stress-action-interval", values["stress-action-interval"]) ??
      profiles.stress.actionIntervalSeconds,
    steps: parseSteps(values.steps),
    mediaDownload: values["no-media-download"] !== true,
    mediaTimeoutSeconds:
      positiveSeconds("media-timeout", values["media-timeout"]) ?? MEDIA_TIMEOUT_SECONDS,
    connectEverything: values["connect-everything"] === true,
  };
}

/** Reads family-load.ts's arguments; throws an {@link ArgumentsError} saying what is wrong. */
export function parseLoadArguments(
  args: readonly string[],
  defaults: { readonly familyFile: string },
): LoadArguments {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...args],
      options: {
        "base-url": { type: "string" },
        origin: { type: "string" },
        profile: { type: "string" },
        members: { type: "string" },
        "sockets-per-member": { type: "string" },
        lists: { type: "string" },
        "items-per-list": { type: "string" },
        "action-interval": { type: "string" },
        duration: { type: "string" },
        "idle-sockets": { type: "string" },
        "connect-everything": { type: "boolean" },
        "setup-link": { type: "string" },
        "family-file": { type: "string" },
        report: { type: "string" },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    throw new ArgumentsError(error instanceof Error ? error.message : String(error));
  }

  if (values["base-url"] === undefined) throw new ArgumentsError("Give --base-url.");
  const baseUrl = httpOrigin("base-url", values["base-url"]);
  const origin =
    values.origin === undefined ? baseUrl.origin : httpOrigin("origin", values.origin).origin;

  const profileName = values.profile ?? "family";
  if (!isProfileName(profileName)) {
    throw new ArgumentsError(
      `--profile must be one of ${Object.keys(profiles).join(", ")}, not ${profileName}.`,
    );
  }
  const base = profiles[profileName];
  const profile: LoadProfile = {
    members: wholeNumber("members", values.members, 0) ?? base.members,
    socketsPerMember:
      wholeNumber("sockets-per-member", values["sockets-per-member"], 0) ?? base.socketsPerMember,
    lists: wholeNumber("lists", values.lists, 1) ?? base.lists,
    itemsPerList: wholeNumber("items-per-list", values["items-per-list"], 0) ?? base.itemsPerList,
    actionIntervalSeconds:
      positiveSeconds("action-interval", values["action-interval"]) ?? base.actionIntervalSeconds,
  };

  return {
    baseUrl: baseUrl.origin,
    origin,
    profileName,
    profile,
    durationSeconds: positiveSeconds("duration", values.duration) ?? 300,
    idleSockets: wholeNumber("idle-sockets", values["idle-sockets"], 0) ?? 0,
    connectEverything: values["connect-everything"] === true,
    setupLink: values["setup-link"],
    familyFile: values["family-file"] ?? defaults.familyFile,
    reportFile: values.report,
  };
}

export interface HomeAssistantCheckArguments {
  readonly baseUrl: string;
  /** How long to follow live events. */
  readonly durationSeconds: number;
  /** Whether to send every member a notification, where the connection may. */
  readonly notify: boolean;
  /** Whether to make a task, where the connection may. */
  readonly createTask: boolean;
}

/** Where the connection's token comes from: an argument would show in the machine's process list. */
export const TOKEN_VARIABLE = "CONNECTION_TOKEN";

export const HOME_ASSISTANT_CHECK_USAGE = `Usage: ${TOKEN_VARIABLE}=TOKEN node --conditions=@nothomealone/source tools/load/src/home-assistant-check.ts --base-url URL [options]

  --base-url URL    the instance, such as https://home.example.com
  --duration D      how long to follow live events, as 90s, 5m or 1h (60s)
  --notify          send every member a notification; needs "Send notifications"
  --create-task     make a task, which a member deletes afterwards; needs "Create tasks"`;

/** Reads home-assistant-check.ts's arguments; throws an {@link ArgumentsError} if one is wrong. */
export function parseHomeAssistantCheckArguments(
  args: readonly string[],
): HomeAssistantCheckArguments {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...args],
      options: {
        "base-url": { type: "string" },
        duration: { type: "string" },
        notify: { type: "boolean" },
        "create-task": { type: "boolean" },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    throw new ArgumentsError(error instanceof Error ? error.message : String(error));
  }
  if (values["base-url"] === undefined) throw new ArgumentsError("Give --base-url.");
  return {
    baseUrl: httpOrigin("base-url", values["base-url"]).origin,
    durationSeconds: positiveSeconds("duration", values.duration) ?? 60,
    notify: values.notify === true,
    createTask: values["create-task"] === true,
  };
}
