import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { access, open, readFile, readdir, rename, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { configuredDataPaths } from "../paths.ts";
import { parseSnapshotName, RESTORED_SECRET_KEY } from "./layout.ts";

/**
 * The root step of `sudo nothomealone restore <snapshot|name|archive>` on a systemd host
 * (docs/installation/updates-and-backups.md#restore, decision 0009). It stops the service, runs the
 * data step (`dist/cli.js restore`, restore.ts) as the service user, puts a restored key in place
 * of the systemd credential, starts the service and waits for its health endpoint.
 *
 * The data step does the restore itself and never stops or starts anything, so the same step runs
 * in the container (decision 0021); only this step needs root, for systemctl and the credential.
 */

/** The installed layout the install script also uses (docs/installation/install-script.md). */
export const HOST_INSTALL = {
  unit: "nothomealone",
  user: "nothomealone",
  group: "nothomealone",
  configFile: "/etc/nothomealone/config.env",
  credentialFile: "/etc/nothomealone/credentials/secret.key",
  defaultDataDir: "/var/lib/nothomealone",
  defaultListenHost: "127.0.0.1",
  defaultListenPort: 8470,
} as const;

/** The credential's name in the unit's `LoadCredential=` line, read by the server. */
const CREDENTIAL_NAME = "secret.key";
const HEALTH_PATH = "/api/v1/health";
const HEALTH_DEADLINE_MS = 30_000;
const HEALTH_POLL_MS = 1_000;
const HEALTH_REQUEST_TIMEOUT_MS = 2_000;
const JOURNAL_HINT = `See why with: journalctl -u ${HOST_INSTALL.unit}`;

export interface CommandResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface CommandRunner {
  run(command: string, args: readonly string[]): Promise<CommandResult>;
}

export interface HostFs {
  exists(path: string): Promise<boolean>;
  /** undefined when the file doesn't exist. */
  readText(path: string): Promise<string | undefined>;
  /** [] when the folder doesn't exist. */
  listFolder(path: string): Promise<readonly string[]>;
  /** Writes `from`'s bytes to `to` as a new 0600 file (temp file + fsync + rename), owned by root. */
  installPrivateFile(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** The snapshots' folder: `backups/` in the files folder in use, as the data folder's state names it. */
  backupsFolder(dataDir: string): Promise<string>;
}

export interface HostRestoreOptions {
  /** As the admin typed it: a snapshot folder, a snapshot's bare name or an archive. */
  readonly source: string;
  /** The admin's working directory, to resolve a relative path. */
  readonly workingDirectory: string;
  /** process.execPath: the release's own Node, which the service runs too. */
  readonly node: string;
  /** The folder holding dist/cli.js. */
  readonly serverFolder: string;
  readonly runner: CommandRunner;
  readonly fs: HostFs;
  readonly fetch: (url: string) => Promise<{ readonly status: number }>;
  readonly sleep: (ms: number) => Promise<void>;
  /** Milliseconds, for the health deadline. */
  readonly now: () => number;
  /** A line to stdout. */
  readonly print: (line: string) => void;
  /** A line to stderr. */
  readonly printError: (line: string) => void;
}

/**
 * The `KEY=VALUE` lines of a systemd `EnvironmentFile=`, as far as the install script writes them:
 * `#` comments, blank lines and one pair of matching quotes around a value. Lines it can't read are
 * skipped; systemd would warn about them, and the service reads the same file.
 */
export function readEnvironmentFile(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#") || line.startsWith(";")) continue;
    const equals = line.indexOf("=");
    if (equals <= 0) continue;
    const key = line.slice(0, equals).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    values[key] = unquoted(line.slice(equals + 1).trim());
  }
  return values;
}

function unquoted(value: string): string {
  const first = value[0];
  const quoted = value.length >= 2 && (first === '"' || first === "'") && value.endsWith(first);
  return quoted ? value.slice(1, -1) : value;
}

interface HostSettings {
  readonly dataDir: string;
  readonly healthUrl: string;
}

/**
 * DATA_DIR, LISTEN_HOST and LISTEN_PORT as the service gets them: the unit's defaults, then
 * config.env.
 */
async function hostSettings(fs: HostFs): Promise<HostSettings> {
  const text = await fs.readText(HOST_INSTALL.configFile);
  const values = text === undefined ? {} : readEnvironmentFile(text);
  const port = Number(values["LISTEN_PORT"]);
  const listenPort =
    Number.isInteger(port) && port > 0 && port < 65_536 ? port : HOST_INSTALL.defaultListenPort;
  const listenHost = values["LISTEN_HOST"] || HOST_INSTALL.defaultListenHost;
  return {
    dataDir: values["DATA_DIR"] || HOST_INSTALL.defaultDataDir,
    healthUrl: `http://${reachableHost(listenHost)}:${String(listenPort)}${HEALTH_PATH}`,
  };
}

/**
 * The address to reach a server listening on `host` from this machine: loopback for a wildcard
 * address, the address itself otherwise, an IPv6 one in brackets.
 */
function reachableHost(host: string): string {
  if (host === "0.0.0.0") return "127.0.0.1";
  if (host === "::") return "[::1]";
  return host.includes(":") ? `[${host}]` : host;
}

/**
 * A path is made absolute against the admin's folder, since the data step runs elsewhere; a bare
 * snapshot name is passed as it is, for the data step to look up in backups/.
 */
async function resolvedSource(options: HostRestoreOptions): Promise<string> {
  const { source, workingDirectory, fs } = options;
  const asPath = resolve(workingDirectory, source);
  return source.includes("/") || (await fs.exists(asPath)) ? asPath : source;
}

/** The pre-restore snapshots in backups/, newest first. */
async function preRestoreSnapshots(fs: HostFs, backups: string): Promise<readonly string[]> {
  const names = await fs.listFolder(backups);
  return names
    .map((name) => ({ name, parsed: parseSnapshotName(name) }))
    .filter(({ parsed }) => parsed?.kind === "pre-restore")
    .toSorted((a, b) => (b.parsed?.takenAt.getTime() ?? 0) - (a.parsed?.takenAt.getTime() ?? 0))
    .map(({ name }) => name);
}

/** The pre-restore snapshot this restore made, if it got that far. */
async function keptSnapshot(
  fs: HostFs,
  backups: string,
  before: ReadonlySet<string>,
): Promise<string | undefined> {
  const name = (await preRestoreSnapshots(fs, backups)).find((found) => !before.has(found));
  return name === undefined ? undefined : join(backups, name);
}

/**
 * The data step as a transient unit of the service user, with the unit's own umask, config.env and
 * credential, so it reads the same key and writes files the service can read.
 */
async function dataStepArguments(
  options: HostRestoreOptions,
  dataDir: string,
  source: string,
): Promise<string[]> {
  const credential = (await options.fs.exists(HOST_INSTALL.credentialFile))
    ? [`--property=LoadCredential=${CREDENTIAL_NAME}:${HOST_INSTALL.credentialFile}`]
    : [];
  return [
    "--pipe",
    "--wait",
    "--quiet",
    "--collect",
    `--uid=${HOST_INSTALL.user}`,
    `--gid=${HOST_INSTALL.group}`,
    "--property=UMask=0077",
    `--working-directory=${options.serverFolder}`,
    `--property=EnvironmentFile=-${HOST_INSTALL.configFile}`,
    "--setenv=NODE_ENV=production",
    `--setenv=DATA_DIR=${dataDir}`,
    ...credential,
    options.node,
    "--disable-proto=delete",
    "dist/cli.js",
    "restore",
    source,
  ];
}

function printLines(text: string, print: (line: string) => void): void {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  for (const line of lines) print(line);
}

function systemctl(runner: CommandRunner, verb: string): Promise<CommandResult> {
  return runner.run("systemctl", [verb, HOST_INSTALL.unit]);
}

function reasonOf(result: CommandResult): string {
  const reason = result.stderr.trim() || result.stdout.trim();
  return reason === "" ? `exit code ${result.exitCode}` : reason;
}

/** True once the health endpoint answers 200, false when it hasn't within the deadline. */
async function waitForHealth(options: HostRestoreOptions, url: string): Promise<boolean> {
  const deadline = options.now() + HEALTH_DEADLINE_MS;
  for (;;) {
    const { status } = await options.fetch(url);
    if (status === 200) return true;
    if (options.now() >= deadline) return false;
    await options.sleep(HEALTH_POLL_MS);
  }
}

/** Answers the exit code: 0 or 1. */
export async function hostRestore(options: HostRestoreOptions): Promise<number> {
  const { runner, fs, print, printError } = options;
  const { dataDir, healthUrl } = await hostSettings(fs);
  const source = await resolvedSource(options);

  const wasActive = (await systemctl(runner, "is-active")).exitCode === 0;
  const stop = await systemctl(runner, "stop");
  if (stop.exitCode !== 0) {
    printError(`Could not stop ${HOST_INSTALL.unit}: ${reasonOf(stop)}`);
    printError("Nothing was restored.");
    return 1;
  }

  // The restore keeps the files folder in use, so its snapshots stay where they are.
  const backups = await fs.backupsFolder(dataDir);
  const before = new Set(await preRestoreSnapshots(fs, backups));
  const dataStep = await runner.run(
    "systemd-run",
    await dataStepArguments(options, dataDir, source),
  );
  printLines(dataStep.stdout, print);
  printLines(dataStep.stderr, printError);

  if (dataStep.exitCode !== 0) {
    return failedDataStep(options, backups, before, wasActive);
  }

  const kept = await keptSnapshot(fs, backups, before);
  if (!(await installRestoredKey(options, dataDir, kept))) return 1;

  const start = await systemctl(runner, "start");
  if (start.exitCode !== 0) {
    printError(`Could not start ${HOST_INSTALL.unit}: ${reasonOf(start)}`);
  } else if (await waitForHealth(options, healthUrl)) {
    print("The service is running.");
    return 0;
  } else {
    printError(
      `The service did not answer its health check within ${HEALTH_DEADLINE_MS / 1000} seconds.`,
    );
  }
  printKept(printError, kept);
  printError(JOURNAL_HINT);
  return 1;
}

/**
 * A failed data step may have stopped before or after keeping the current data; the service comes
 * back only if it ran before, so a restore never starts a service the admin had stopped.
 */
async function failedDataStep(
  options: HostRestoreOptions,
  backups: string,
  before: ReadonlySet<string>,
  wasActive: boolean,
): Promise<number> {
  const { runner, fs, printError } = options;
  printError("The restore failed.");
  const kept = await keptSnapshot(fs, backups, before);
  if (kept === undefined) {
    printError("The data was not changed.");
  } else {
    printKept(printError, kept);
  }
  if (wasActive) {
    const start = await systemctl(runner, "start");
    if (start.exitCode !== 0) {
      printError(`Could not start ${HOST_INSTALL.unit} again: ${reasonOf(start)}`);
      printError(JOURNAL_HINT);
    }
  }
  return 1;
}

/**
 * The service user can't write the credential under /etc, so the data step leaves a restored key
 * in the data folder; it goes over the credential before the service starts, since the restored
 * data is sealed with it. A failure leaves the service stopped: started with the old key, it
 * couldn't read members' second factors.
 */
async function installRestoredKey(
  options: HostRestoreOptions,
  dataDir: string,
  kept: string | undefined,
): Promise<boolean> {
  const { fs, print, printError } = options;
  const restoredKey = join(dataDir, RESTORED_SECRET_KEY);
  if (!(await fs.exists(restoredKey))) return true;
  try {
    await fs.installPrivateFile(restoredKey, HOST_INSTALL.credentialFile);
    await fs.remove(restoredKey);
  } catch (error) {
    printError(
      `Could not put the restored key in ${HOST_INSTALL.credentialFile}: ${messageOf(error)}`,
    );
    printError(`The restored key is still in ${restoredKey}.`);
    printKept(printError, kept);
    printError(`The service was left stopped.`);
    return false;
  }
  print(`The restored key replaced the credential ${HOST_INSTALL.credentialFile}.`);
  return true;
}

function printKept(printError: (line: string) => void, kept: string | undefined): void {
  if (kept !== undefined) printError(`The data before the restore is kept as ${kept}.`);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Output of the data step is small; the buffer only bounds a runaway command. */
const MAX_COMMAND_OUTPUT = 16 * 1024 * 1024;

/** No shell; a non-zero exit, or a command that can't start, is a result, never a rejection. */
export const nodeCommandRunner: CommandRunner = {
  run: (command, args) =>
    new Promise((resolveResult) => {
      execFile(
        command,
        [...args],
        { encoding: "utf8", maxBuffer: MAX_COMMAND_OUTPUT },
        (error, stdout, stderr) => {
          if (error === null) {
            resolveResult({ exitCode: 0, stdout, stderr });
            return;
          }
          const exitCode = typeof error.code === "number" ? error.code : 1;
          const started = typeof error.code === "number" || error.code === undefined;
          resolveResult({
            exitCode,
            stdout,
            stderr: started ? stderr : `${stderr}${command}: ${error.message}\n`,
          });
        },
      );
    }),
};

function codeOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}

export const nodeHostFs: HostFs = {
  exists: async (path) => {
    try {
      await access(path);
      return true;
    } catch {
      return false;
    }
  },
  readText: async (path) => {
    try {
      return await readFile(path, "utf8");
    } catch (error) {
      if (codeOf(error) === "ENOENT") return undefined;
      throw error;
    }
  },
  listFolder: async (path) => {
    try {
      return await readdir(path);
    } catch (error) {
      if (codeOf(error) === "ENOENT") return [];
      throw error;
    }
  },
  installPrivateFile: async (from, to) => {
    const folder = dirname(to);
    const temporary = join(folder, `.${basename(to)}.${randomUUID()}.tmp`);
    try {
      const target = await open(temporary, "wx", 0o600);
      try {
        await target.writeFile(await readFile(from));
        await target.sync();
      } finally {
        await target.close();
      }
      await rename(temporary, to);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
    const handle = await open(folder, "r");
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  },
  remove: (path) => rm(path, { force: true }),
  backupsFolder: (dataDir) => Promise.resolve(configuredDataPaths(dataDir).backups),
};

/** Status 0 for a refused connection or a request that timed out: the server isn't up yet. */
export async function nodeHealthFetch(url: string): Promise<{ readonly status: number }> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(HEALTH_REQUEST_TIMEOUT_MS) });
    await response.body?.cancel();
    return { status: response.status };
  } catch {
    return { status: 0 };
  }
}
