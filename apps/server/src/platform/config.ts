import { dirname, isAbsolute, join } from "node:path";
import { installMethods, type InstallMethod } from "@nothomealone/contracts";
import { languages, type Language } from "@nothomealone/translations";
import {
  UPDATE_SOURCE_KEY,
  updateSourceOf,
  UpdateSourceError,
  type UpdateSource,
} from "@nothomealone/update-helper";
import { z } from "zod";
import {
  parseHomeNetworkHost,
  type HomeNetworkHost,
} from "./outgoing-requests/home-network-hosts.ts";
import { REPOSITORY_PATTERN } from "./updates/release-root.ts";

export const logLevels = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;
export type LogLevel = (typeof logLevels)[number];

/** The server's settings, read once at start from the environment (`/etc/nothomealone/config.env`). */
export interface Config {
  /** The data volume: the database, uploaded files and backups. */
  readonly dataDir: string;
  readonly listenHost: string;
  readonly listenPort: number;
  /** Where members reach the instance, such as `https://home.example.org`; required in production. */
  readonly publicOrigin: string | undefined;
  readonly logLevel: LogLevel;
  /** The language the instance was set up in, which a member starts in. */
  readonly defaultLanguage: Language;
  /** `NODE_ENV` is `production`; outside it, an SSO provider may be a local test one. */
  readonly production: boolean;
  /**
   * How the instance was installed, so Settings › Backups shows the commands in the form the admin
   * runs them; the container image sets `container`.
   */
  readonly installMethod: InstallMethod;
  /**
   * Whether the app may ask GitHub for releases (`UPDATE_CHECK`); off, nothing is installed from
   * Settings either (docs/installation/decisions/0020-release-check.md).
   */
  readonly updateCheck: boolean;
  /**
   * Where the release check asks for the latest release (`UPDATE_CHECK_API_ORIGIN`): GitHub's API,
   * or, outside production, a local stub such as the e2e tests'.
   */
  readonly updateCheckApiOrigin: string;
  /**
   * The repository the release check asks about when the release has no `REPOSITORY` file
   * (`UPDATE_CHECK_REPOSITORY`, outside production only), such as a server run from the repository.
   */
  readonly updateCheckRepository: string | undefined;
  /**
   * Where updates come from (`NOTHOMEALONE_UPDATE_SOURCE`, `_REPOSITORY` and `_BRANCH`, which only
   * the installer writes): signed releases, or on a test instance one branch of one repository
   * (docs/installation/git-mode.md). The app only reads them.
   */
  readonly updateSource: UpdateSource;
  /**
   * The folder holding `ffmpeg` and `ffprobe` (`FFMPEG_DIR`), which video and HEIC are prepared
   * with (docs/chat/decisions/0008); the release's own by default.
   */
  readonly ffmpegDir: string;
  /**
   * The folder of the family map's fonts and sprites (`MAP_ASSETS_DIR`), served at `/map-assets/`
   * (docs/location/maps.md#the-map-file); the release's own by default. A server run from the
   * checkout sets it to `apps/server/.map-assets`, which `pnpm map-assets` fills.
   */
  readonly mapAssetsDir: string;
  /**
   * The one Protomaps build the family's map file is cut from (`LOCATION_MAP_SOURCE`), an https URL
   * of a PMTiles archive: the project's own copy of a build, or the family's. Unset, the newest
   * build Protomaps lists at build-metadata.protomaps.dev that fits the release's map style
   * (docs/location/maps.md#the-map-file).
   */
  readonly locationMapSource: string | undefined;
  /**
   * The hosts inside the home network that outside calendars may be fetched from
   * (`CALENDAR_HOME_NETWORK_HOSTS`), such as `nas.local, 192.168.1.5:5232`; none by default, when
   * only public addresses are fetched (docs/calendar/decisions/0014-outside-calendars.md).
   */
  readonly calendarHomeNetworkHosts: readonly HomeNetworkHost[];
  /**
   * Demo mode (`DEMO_MODE`), for a public instance an app store's reviewers sign in to with a
   * username and password: no admin needs a second factor
   * (docs/accounts-and-access/decisions/0028-demo-mode.md). Off by default.
   */
  readonly demoMode: boolean;
  /**
   * Where Sign in with Apple's endpoints are (`APPLE_SIGN_IN_ORIGIN`, outside production only), such
   * as the e2e tests' stub; Apple's own when unset.
   */
  readonly appleSignInOrigin: string | undefined;
}

/** GitHub's REST API, which the release check asks (docs/installation/decisions/0020-release-check.md). */
export const GITHUB_API_ORIGIN = "https://api.github.com";

/**
 * Settings that point the release check or Sign in with Apple elsewhere, for tests: a release asks
 * GitHub and Apple only.
 */
const DEVELOPMENT_ONLY_KEYS = [
  "UPDATE_CHECK_API_ORIGIN",
  "UPDATE_CHECK_REPOSITORY",
  "APPLE_SIGN_IN_ORIGIN",
] as const;

/** Thrown when the environment holds a bad setting; its message names every bad key at once. */
export class ConfigError extends Error {
  override readonly name = "ConfigError";
  readonly keys: readonly string[];

  constructor(problems: readonly ConfigProblem[]) {
    super(
      `The configuration is not valid:\n${problems.map((p) => `  ${p.key}: ${p.message}`).join("\n")}`,
    );
    this.keys = [...new Set(problems.map((problem) => problem.key))];
  }
}

interface ConfigProblem {
  readonly key: string;
  readonly message: string;
}

/** An empty variable (`KEY=` in an env file) counts as unset, so its default applies. */
const optional = <Schema extends z.ZodType>(schema: Schema) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const originSchema = z.string().refine(isHttpOrigin, {
  message: "must be an http(s) origin such as https://home.example.org, with no path",
});

const absolutePathSchema = z.string().refine(isAbsolute, { message: "must be an absolute path" });

/** Comma-separated hosts; a comma with nothing after it is let through. */
const homeNetworkHostsSchema = z.string().transform((value, context) => {
  const entries = value.split(",").map((entry) => entry.trim());
  const hosts: HomeNetworkHost[] = [];
  for (const entry of entries.filter((text) => text !== "")) {
    const host = parseHomeNetworkHost(entry);
    if (host === undefined) {
      context.addIssue({
        code: "custom",
        message: "must be hosts such as nas.local or 192.168.1.5:5232, separated by commas",
      });
      return z.NEVER;
    }
    hosts.push(host);
  }
  return hosts;
});

const environmentSchema = z.object({
  NODE_ENV: optional(z.string()),
  DATA_DIR: optional(absolutePathSchema),
  LISTEN_HOST: optional(z.string()),
  LISTEN_PORT: optional(
    z.coerce
      .number()
      .int({ message: "must be a whole number" })
      .min(1, { message: "must be from 1 to 65535" })
      .max(65_535, { message: "must be from 1 to 65535" }),
  ),
  PUBLIC_ORIGIN: optional(originSchema),
  LOG_LEVEL: optional(z.enum(logLevels, { message: `must be one of ${logLevels.join(", ")}` })),
  DEFAULT_LANGUAGE: optional(
    z.enum(languages, { message: `must be one of ${languages.join(", ")}` }),
  ),
  INSTALL_METHOD: optional(
    z.enum(installMethods, { message: `must be one of ${installMethods.join(", ")}` }),
  ),
  UPDATE_CHECK: optional(z.enum(["true", "false"], { message: "must be true or false" })),
  UPDATE_CHECK_API_ORIGIN: optional(originSchema),
  UPDATE_CHECK_REPOSITORY: optional(
    z.string().regex(REPOSITORY_PATTERN, { message: "must be a GitHub owner/repository" }),
  ),
  FFMPEG_DIR: optional(absolutePathSchema),
  MAP_ASSETS_DIR: optional(absolutePathSchema),
  LOCATION_MAP_SOURCE: optional(
    z.string().refine(isHttpsUrl, { message: "must be an https URL of a PMTiles build" }),
  ),
  CALENDAR_HOME_NETWORK_HOSTS: optional(homeNetworkHostsSchema),
  DEMO_MODE: optional(z.enum(["true", "false"], { message: "must be true or false" })),
  APPLE_SIGN_IN_ORIGIN: optional(originSchema),
});

/** Reads the config from `process.env` or the like; throws a {@link ConfigError} naming every bad key. */
export function loadConfig(environment: Readonly<Record<string, string | undefined>>): Config {
  const parsed = environmentSchema.safeParse(environment);
  const problems: ConfigProblem[] = parsed.success
    ? []
    : parsed.error.issues.map((issue) => ({ key: String(issue.path[0]), message: issue.message }));
  // Checked apart from the schema, so the problem is reported along with every other one.
  const production = environment["NODE_ENV"] === "production";
  const publicOrigin = environment["PUBLIC_ORIGIN"];
  if (production && (publicOrigin === undefined || publicOrigin === "")) {
    problems.push({ key: "PUBLIC_ORIGIN", message: "is required when NODE_ENV is production" });
  }
  for (const key of DEVELOPMENT_ONLY_KEYS) {
    const value = environment[key];
    if (production && value !== undefined && value !== "") {
      problems.push({ key, message: "is for development only and not allowed in production" });
    }
  }
  const updateSource = readUpdateSource(environment, problems);
  if (!parsed.success || problems.length > 0 || updateSource === undefined) {
    throw new ConfigError(problems);
  }

  const values = parsed.data;
  return {
    dataDir: values.DATA_DIR ?? "/var/lib/nothomealone",
    listenHost: values.LISTEN_HOST ?? "127.0.0.1",
    listenPort: values.LISTEN_PORT ?? 8470,
    publicOrigin:
      values.PUBLIC_ORIGIN === undefined ? undefined : new URL(values.PUBLIC_ORIGIN).origin,
    logLevel: values.LOG_LEVEL ?? "info",
    defaultLanguage: values.DEFAULT_LANGUAGE ?? "pl",
    production,
    installMethod: values.INSTALL_METHOD ?? "script",
    updateCheck: values.UPDATE_CHECK !== "false",
    updateCheckApiOrigin:
      values.UPDATE_CHECK_API_ORIGIN === undefined
        ? GITHUB_API_ORIGIN
        : new URL(values.UPDATE_CHECK_API_ORIGIN).origin,
    updateCheckRepository: values.UPDATE_CHECK_REPOSITORY,
    updateSource,
    ffmpegDir: values.FFMPEG_DIR ?? releaseFfmpegDir(process.execPath),
    mapAssetsDir: values.MAP_ASSETS_DIR ?? releaseMapAssetsDir(process.execPath),
    locationMapSource: values.LOCATION_MAP_SOURCE,
    calendarHomeNetworkHosts: values.CALENDAR_HOME_NETWORK_HOSTS ?? [],
    demoMode: values.DEMO_MODE === "true",
    appleSignInOrigin:
      values.APPLE_SIGN_IN_ORIGIN === undefined
        ? undefined
        : new URL(values.APPLE_SIGN_IN_ORIGIN).origin,
  };
}

/** The update source the environment names, as the helper reads it; undefined after a problem. */
function readUpdateSource(
  environment: Readonly<Record<string, string | undefined>>,
  problems: ConfigProblem[],
): UpdateSource | undefined {
  try {
    return updateSourceOf((key) => environment[key]);
  } catch (error) {
    if (!(error instanceof UpdateSourceError)) throw error;
    problems.push({ key: UPDATE_SOURCE_KEY, message: error.message });
    return undefined;
  }
}

/**
 * The release's own ffmpeg (docs/installation/decisions/0023-bundled-ffmpeg.md), found from its
 * Node as `restore` finds the release: `<release>/node/bin/node` beside `<release>/ffmpeg/bin/`.
 */
export function releaseFfmpegDir(nodePath: string): string {
  return join(dirname(nodePath), "..", "..", "ffmpeg", "bin");
}

/**
 * The release's own map fonts and sprites (scripts/release/map-assets.ts), found from its Node as
 * {@link releaseFfmpegDir} finds ffmpeg: `<release>/node/bin/node` beside `<release>/map-assets/`.
 */
export function releaseMapAssetsDir(nodePath: string): string {
  return join(dirname(nodePath), "..", "..", "map-assets");
}

/**
 * Where members reach the instance: `PUBLIC_ORIGIN`, or on a developer's machine, where it may be
 * unset, `http://localhost:<port>`, where a browser keeps Secure cookies as on HTTPS.
 */
export function instanceOrigin(config: Pick<Config, "publicOrigin" | "listenPort">): string {
  return config.publicOrigin ?? `http://localhost:${String(config.listenPort)}`;
}

/** An https URL with no credentials in it, as a map build's place is. */
function isHttpsUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && url.username === "" && url.password === "";
}

function isHttpOrigin(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    (url.protocol === "http:" || url.protocol === "https:") &&
    url.username === "" &&
    url.password === "" &&
    url.pathname === "/" &&
    url.search === "" &&
    url.hash === "" &&
    // The URL parser adds the "/" itself: anything after the host beyond one "/" is a path.
    (value === url.origin || value === `${url.origin}/`)
  );
}
