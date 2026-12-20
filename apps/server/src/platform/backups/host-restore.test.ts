import { describe, expect, it } from "vitest";
import { RESTORED_SECRET_KEY } from "./layout.ts";
import {
  HOST_INSTALL,
  hostRestore,
  readEnvironmentFile,
  type CommandResult,
  type CommandRunner,
  type HostFs,
  type HostRestoreOptions,
} from "./host-restore.ts";

const DATA = HOST_INSTALL.defaultDataDir;
const BACKUPS = `${DATA}/backups`;
const NODE = "/opt/nothomealone/current/node/bin/node";
const SERVER = "/opt/nothomealone/current/server";
const OLD_PRE_RESTORE = "pre-restore-20261201T030000000Z";
const NEW_PRE_RESTORE = "pre-restore-20261213T101500000Z";
const SNAPSHOT = "daily-20261212T030000000Z";

const ok: CommandResult = { exitCode: 0, stdout: "", stderr: "" };

/** Records each command and each filesystem change in one log, to check their order. */
class FakeHost implements CommandRunner, HostFs {
  readonly log: string[] = [];
  readonly calls: { command: string; args: readonly string[] }[] = [];
  readonly files = new Map<string, string>();
  readonly folders = new Map<string, string[]>([[BACKUPS, [SNAPSHOT, OLD_PRE_RESTORE]]]);
  /** The files folder in use, as the data folder's state file names it; the data folder by default. */
  filesFolder: string | undefined;
  active = true;
  stopResult = ok;
  startResult = ok;
  /** What the data step does to the data folder, and how it ends. */
  dataStep: (host: FakeHost, args: readonly string[]) => CommandResult = (host) => {
    host.folder(BACKUPS).push(NEW_PRE_RESTORE);
    return {
      exitCode: 0,
      stdout: `Restored from ${BACKUPS}/${SNAPSHOT}. The data before the restore is kept as ${BACKUPS}/${NEW_PRE_RESTORE}.\n`,
      stderr: "",
    };
  };

  folder(path: string): string[] {
    const found = this.folders.get(path) ?? [];
    this.folders.set(path, found);
    return found;
  }

  async run(command: string, args: readonly string[]): Promise<CommandResult> {
    this.calls.push({ command, args });
    this.log.push(command === "systemctl" ? `systemctl ${args[0]}` : command);
    if (command === "systemd-run") return this.dataStep(this, args);
    if (command !== "systemctl") throw new Error(`unexpected command ${command}`);
    switch (args[0]) {
      case "is-active":
        return this.active
          ? { exitCode: 0, stdout: "active\n", stderr: "" }
          : { ...ok, exitCode: 3 };
      case "stop":
        return this.stopResult;
      case "start":
        return this.startResult;
      default:
        throw new Error(`unexpected systemctl ${args[0]}`);
    }
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(path) || this.folders.has(path);
  }

  async readText(path: string): Promise<string | undefined> {
    return this.files.get(path);
  }

  async listFolder(path: string): Promise<readonly string[]> {
    return [...(this.folders.get(path) ?? [])];
  }

  async installPrivateFile(from: string, to: string): Promise<void> {
    const bytes = this.files.get(from);
    if (bytes === undefined) throw new Error(`${from} doesn't exist`);
    this.log.push(`install ${from} ${to}`);
    this.files.set(to, bytes);
  }

  async remove(path: string): Promise<void> {
    this.log.push(`remove ${path}`);
    this.files.delete(path);
  }

  async backupsFolder(dataDir: string): Promise<string> {
    return `${this.filesFolder ?? dataDir}/backups`;
  }
}

interface Run {
  readonly host: FakeHost;
  readonly out: string[];
  readonly err: string[];
  readonly urls: string[];
  readonly options: HostRestoreOptions;
}

/** Health answers the statuses in turn, then the last one forever; the clock moves only on sleep. */
function setUp(host: FakeHost, statuses: readonly number[] = [0, 0, 200], source = SNAPSHOT): Run {
  const out: string[] = [];
  const err: string[] = [];
  const urls: string[] = [];
  let clock = 1_000_000;
  let answered = 0;
  const options: HostRestoreOptions = {
    source,
    workingDirectory: "/root",
    node: NODE,
    serverFolder: SERVER,
    runner: host,
    fs: host,
    fetch: async (url) => {
      urls.push(url);
      host.log.push("health");
      const status = statuses[Math.min(answered, statuses.length - 1)] ?? 0;
      answered += 1;
      return { status };
    },
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
    print: (line) => out.push(line),
    printError: (line) => err.push(line),
  };
  return { host, out, err, urls, options };
}

function dataStepArgs(host: FakeHost): readonly string[] {
  const call = host.calls.find(({ command }) => command === "systemd-run");
  if (call === undefined) throw new Error("the data step didn't run");
  return call.args;
}

function expectedArgs(dataDir: string, source: string, credential: boolean): string[] {
  return [
    "--pipe",
    "--wait",
    "--quiet",
    "--collect",
    "--uid=nothomealone",
    "--gid=nothomealone",
    "--property=UMask=0077",
    `--working-directory=${SERVER}`,
    "--property=EnvironmentFile=-/etc/nothomealone/config.env",
    "--setenv=NODE_ENV=production",
    `--setenv=DATA_DIR=${dataDir}`,
    ...(credential
      ? ["--property=LoadCredential=secret.key:/etc/nothomealone/credentials/secret.key"]
      : []),
    NODE,
    "--disable-proto=delete",
    "dist/cli.js",
    "restore",
    source,
  ];
}

describe("hostRestore", () => {
  it("stops, restores as the service user, installs the restored key, starts and waits for health", async () => {
    const host = new FakeHost();
    host.files.set(HOST_INSTALL.credentialFile, "old key");
    const restoredKey = `${DATA}/${RESTORED_SECRET_KEY}`;
    host.dataStep = (fake) => {
      fake.folder(BACKUPS).push(NEW_PRE_RESTORE);
      fake.files.set(restoredKey, "restored key");
      return { exitCode: 0, stdout: "Restored.\n", stderr: "" };
    };
    const run = setUp(host);

    expect(await hostRestore(run.options)).toBe(0);

    expect(host.log).toEqual([
      "systemctl is-active",
      "systemctl stop",
      "systemd-run",
      `install ${restoredKey} ${HOST_INSTALL.credentialFile}`,
      `remove ${restoredKey}`,
      "systemctl start",
      "health",
      "health",
      "health",
    ]);
    expect(dataStepArgs(host)).toEqual(expectedArgs(DATA, SNAPSHOT, true));
    expect(host.files.get(HOST_INSTALL.credentialFile)).toBe("restored key");
    expect(run.urls[0]).toBe("http://127.0.0.1:8470/api/v1/health");
    expect(run.out).toEqual([
      "Restored.",
      `The restored key replaced the credential ${HOST_INSTALL.credentialFile}.`,
      "The service is running.",
    ]);
    expect(run.err).toEqual([]);
  });

  it("gives no credential when the credential file doesn't exist, and installs no key", async () => {
    const host = new FakeHost();
    const run = setUp(host, [200]);

    expect(await hostRestore(run.options)).toBe(0);

    expect(dataStepArgs(host)).toEqual(expectedArgs(DATA, SNAPSHOT, false));
    expect(host.log).toEqual([
      "systemctl is-active",
      "systemctl stop",
      "systemd-run",
      "systemctl start",
      "health",
    ]);
    expect(run.out[0]).toMatch(/^Restored from /);
  });

  it("restores nothing when the service doesn't stop", async () => {
    const host = new FakeHost();
    host.stopResult = { exitCode: 1, stdout: "", stderr: "Access denied\n" };
    const run = setUp(host);

    expect(await hostRestore(run.options)).toBe(1);

    expect(host.log).toEqual(["systemctl is-active", "systemctl stop"]);
    expect(run.err).toEqual([
      "Could not stop nothomealone: Access denied",
      "Nothing was restored.",
    ]);
  });

  it("starts the service again after a failed data step when it was running", async () => {
    const host = new FakeHost();
    host.dataStep = () => ({ exitCode: 1, stdout: "", stderr: "No snapshot named x.\n" });
    const run = setUp(host);

    expect(await hostRestore(run.options)).toBe(1);

    expect(host.log).toEqual([
      "systemctl is-active",
      "systemctl stop",
      "systemd-run",
      "systemctl start",
    ]);
    expect(run.err).toEqual([
      "No snapshot named x.",
      "The restore failed.",
      "The data was not changed.",
    ]);
  });

  it("leaves the service stopped after a failed data step when it wasn't running", async () => {
    const host = new FakeHost();
    host.active = false;
    host.dataStep = (fake) => {
      fake.folder(BACKUPS).push(NEW_PRE_RESTORE);
      return { exitCode: 1, stdout: "", stderr: "The archive is damaged.\n" };
    };
    const run = setUp(host);

    expect(await hostRestore(run.options)).toBe(1);

    expect(host.log).toEqual(["systemctl is-active", "systemctl stop", "systemd-run"]);
    expect(run.err).toContain(
      `The data before the restore is kept as ${BACKUPS}/${NEW_PRE_RESTORE}.`,
    );
  });

  it("fails when the health check never answers 200 within 30 seconds", async () => {
    const host = new FakeHost();
    const run = setUp(host, [503]);

    expect(await hostRestore(run.options)).toBe(1);

    // At 0, 1, …, 30 seconds.
    expect(run.urls).toHaveLength(31);
    expect(run.out.at(-1)).not.toBe("The service is running.");
    expect(run.err).toEqual([
      "The service did not answer its health check within 30 seconds.",
      `The data before the restore is kept as ${BACKUPS}/${NEW_PRE_RESTORE}.`,
      "See why with: journalctl -u nothomealone",
    ]);
  });

  it("fails when the service doesn't start", async () => {
    const host = new FakeHost();
    host.startResult = { exitCode: 1, stdout: "", stderr: "Job failed.\n" };
    const run = setUp(host);

    expect(await hostRestore(run.options)).toBe(1);

    expect(run.urls).toEqual([]);
    expect(run.err).toEqual([
      "Could not start nothomealone: Job failed.",
      `The data before the restore is kept as ${BACKUPS}/${NEW_PRE_RESTORE}.`,
      "See why with: journalctl -u nothomealone",
    ]);
  });

  it("leaves the service stopped when the restored key can't be installed", async () => {
    const host = new FakeHost();
    host.dataStep = (fake) => {
      fake.folder(BACKUPS).push(NEW_PRE_RESTORE);
      fake.files.set(`${DATA}/${RESTORED_SECRET_KEY}`, "restored key");
      return ok;
    };
    host.installPrivateFile = async () => {
      throw new Error("No such file or directory");
    };
    const run = setUp(host);

    expect(await hostRestore(run.options)).toBe(1);

    expect(host.log).not.toContain("systemctl start");
    expect(run.err).toContain(
      `The data before the restore is kept as ${BACKUPS}/${NEW_PRE_RESTORE}.`,
    );
    expect(run.err).toContain("The service was left stopped.");
  });

  it("reads DATA_DIR and LISTEN_PORT from config.env", async () => {
    const host = new FakeHost();
    host.files.set(
      HOST_INSTALL.configFile,
      "PUBLIC_ORIGIN=https://home.example.org\nDATA_DIR='/srv/nha'\nLISTEN_PORT=\"9000\"\n",
    );
    host.folders.set("/srv/nha/backups", []);
    host.dataStep = (fake) => {
      fake.folder("/srv/nha/backups").push(NEW_PRE_RESTORE);
      return ok;
    };
    const run = setUp(host, [503]);

    expect(await hostRestore(run.options)).toBe(1);

    expect(dataStepArgs(host)).toEqual(expectedArgs("/srv/nha", SNAPSHOT, false));
    expect(run.urls[0]).toBe("http://127.0.0.1:9000/api/v1/health");
    expect(run.err).toContain(
      `The data before the restore is kept as /srv/nha/backups/${NEW_PRE_RESTORE}.`,
    );
  });

  it("finds the pre-restore snapshot in the files folder in use when it isn't the data folder", async () => {
    const host = new FakeHost();
    host.filesFolder = "/mnt/photos/nothomealone";
    const backups = "/mnt/photos/nothomealone/backups";
    host.folders.set(backups, [OLD_PRE_RESTORE]);
    host.dataStep = (fake) => {
      fake.folder(backups).push(NEW_PRE_RESTORE);
      return { exitCode: 1, stdout: "", stderr: "The archive is damaged.\n" };
    };
    const run = setUp(host);

    expect(await hostRestore(run.options)).toBe(1);

    expect(dataStepArgs(host)).toEqual(expectedArgs(DATA, SNAPSHOT, false));
    expect(run.err).toContain(
      `The data before the restore is kept as ${backups}/${NEW_PRE_RESTORE}.`,
    );
  });

  it.each([
    ["192.168.1.10", "http://192.168.1.10:8470/api/v1/health"],
    ["0.0.0.0", "http://127.0.0.1:8470/api/v1/health"],
    ["::", "http://[::1]:8470/api/v1/health"],
    ["fd00::10", "http://[fd00::10]:8470/api/v1/health"],
  ])("checks health where the server listens, for LISTEN_HOST=%s", async (listenHost, url) => {
    const host = new FakeHost();
    host.files.set(HOST_INSTALL.configFile, `LISTEN_HOST=${listenHost}\n`);
    const run = setUp(host, [200]);

    expect(await hostRestore(run.options)).toBe(0);

    expect(run.urls[0]).toBe(url);
  });

  it("resolves a relative path against the admin's folder", async () => {
    const host = new FakeHost();
    const run = setUp(host, [200], "usb/nothomealone-20261212T030000000Z.tar");

    expect(await hostRestore(run.options)).toBe(0);

    expect(dataStepArgs(host).at(-1)).toBe("/root/usb/nothomealone-20261212T030000000Z.tar");
  });

  it("resolves a file name that exists in the admin's folder", async () => {
    const host = new FakeHost();
    host.files.set("/root/nothomealone-20261212T030000000Z.tar", "");
    const run = setUp(host, [200], "nothomealone-20261212T030000000Z.tar");

    expect(await hostRestore(run.options)).toBe(0);

    expect(dataStepArgs(host).at(-1)).toBe("/root/nothomealone-20261212T030000000Z.tar");
  });

  it("passes a bare snapshot name as it is", async () => {
    const host = new FakeHost();
    const run = setUp(host, [200], SNAPSHOT);

    expect(await hostRestore(run.options)).toBe(0);

    expect(dataStepArgs(host).at(-1)).toBe(SNAPSHOT);
  });
});

describe("readEnvironmentFile", () => {
  it("reads pairs, skipping comments and blank lines, and strips matching quotes", () => {
    const text = [
      "# NotHomeAlone settings",
      "",
      "PUBLIC_ORIGIN=https://home.example.org",
      '  DATA_DIR = "/srv/nothomealone"  ',
      "LISTEN_PORT='9000'",
      "MIXED=\"value'",
      "EMPTY=",
      "WITH_EQUALS=a=b",
      "not a pair",
      "=no key",
      "; also a comment",
    ].join("\n");

    expect(readEnvironmentFile(text)).toEqual({
      PUBLIC_ORIGIN: "https://home.example.org",
      DATA_DIR: "/srv/nothomealone",
      LISTEN_PORT: "9000",
      MIXED: "\"value'",
      EMPTY: "",
      WITH_EQUALS: "a=b",
    });
  });

  it("reads Windows line ends and an empty file", () => {
    expect(readEnvironmentFile("A=1\r\nB=2\r\n")).toEqual({ A: "1", B: "2" });
    expect(readEnvironmentFile("")).toEqual({});
  });
});
