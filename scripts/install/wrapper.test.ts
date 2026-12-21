// The CLI wrapper, /usr/local/bin/nothomealone (deploy/bin/nothomealone), run in a fake root with
// the harness's shims: which commands it runs as the service user, how, and what backup-target,
// files-folder and restore change on the host.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  answer,
  newSandbox,
  ownerOf,
  runScript,
  type Sandbox,
  type ScriptRun,
  shimLog,
  wrapperScript,
} from "./harness.ts";

const SERVER_DIR = "/opt/nothomealone/current/server";
const NODE = "/opt/nothomealone/current/node/bin/node";
const DATA_DIR = "/var/lib/nothomealone";
const CREDENTIAL = "/etc/nothomealone/credentials/secret.key";
const DROP_IN = "/etc/systemd/system/nothomealone.service.d/backup-target.conf";
const TARGET = "/mnt/backup-disk/nothomealone";
const FILES_DROP_IN = "/etc/systemd/system/nothomealone.service.d/files-folder.conf";
const FILES = "/mnt/disk/nothomealone-files";
const FILES_COMMENT =
  "# Written by nothomealone files-folder; the service keeps the uploaded files and their snapshots here.\n";

const sandboxes: Sandbox[] = [];
afterEach(() => {
  for (const sandbox of sandboxes.splice(0)) sandbox.remove();
});

interface HostOptions {
  /** Whether the installer's secret key credential is in place; true when left out. */
  readonly credential?: boolean;
}

/** A fake installed host: the release's server folder and stub Node, the data folder, the key. */
function installedHost(options: HostOptions = {}): Sandbox {
  const sandbox = newSandbox();
  sandboxes.push(sandbox);
  const at = (path: string) => join(sandbox.root, path);
  mkdirSync(at(`${SERVER_DIR}/dist`), { recursive: true });
  writeFileSync(at(`${SERVER_DIR}/dist/cli.js`), "// stand-in\n");
  mkdirSync(at("/opt/nothomealone/current/node/bin"), { recursive: true });
  writeFileSync(
    at(NODE),
    `#!/usr/bin/env bash\nexec "${join(sandbox.shims, "dispatch")}" node "$0" "$@"\n`,
    { mode: 0o755 },
  );
  mkdirSync(at(DATA_DIR), { recursive: true });
  if (options.credential ?? true) {
    mkdirSync(at("/etc/nothomealone/credentials"), { recursive: true });
    writeFileSync(at(CREDENTIAL), "key\n", { mode: 0o600 });
  }
  return sandbox;
}

/** Makes a folder under the fake root, as a mounted disk's would be. */
function makeFolder(sandbox: Sandbox, path: string): void {
  mkdirSync(join(sandbox.root, path), { recursive: true });
}

function wrapper(
  sandbox: Sandbox,
  args: readonly string[],
  env: Readonly<Record<string, string>> = {},
): ScriptRun {
  return runScript(sandbox, wrapperScript, args, { env });
}

/** The env that puts TARGET on a disk of its own, apart from the data folder's. */
function ownDisk(sandbox: Sandbox, folder = TARGET): Record<string, string> {
  return { SHIM_DEVICES: `${join(sandbox.root, folder)}=2050` };
}

function callsOf(sandbox: Sandbox, command: string): string[] {
  return shimLog(sandbox).filter((line) => line.startsWith(`${command} `));
}

/** The sandbox's last properties, after the writable folders, as two argv words each. */
const SANDBOX_TAIL = [
  "ProtectHome=yes",
  "PrivateTmp=yes",
  "PrivateDevices=yes",
  "NoNewPrivileges=yes",
].flatMap((property) => ["-p", property]);

/** The systemd-run argv the wrapper must give for a service-user command, as the shim logs it. */
function serviceUserRun(
  cliArguments: readonly string[],
  options: { credential?: boolean; filesFolders?: readonly string[]; writable?: string } = {},
): string {
  return [
    "systemd-run",
    "--pipe",
    "--wait",
    "--quiet",
    "--uid=nothomealone",
    "--gid=nothomealone",
    "-p",
    "UMask=0077",
    `--working-directory=${SERVER_DIR}`,
    "-p",
    "EnvironmentFile=-/etc/nothomealone/config.env",
    "--setenv=NODE_ENV=production",
    `--setenv=DATA_DIR=${DATA_DIR}`,
    ...((options.credential ?? true) ? ["-p", `LoadCredential=secret.key:${CREDENTIAL}`] : []),
    "-p",
    "ProtectSystem=strict",
    "-p",
    `ReadWritePaths=${DATA_DIR}`,
    ...(options.filesFolders ?? []).flatMap((folder) => ["-p", `ReadWritePaths=-${folder}`]),
    ...(options.writable === undefined ? [] : ["-p", `ReadWritePaths=${options.writable}`]),
    ...SANDBOX_TAIL,
    NODE,
    "--disable-proto=delete",
    "dist/cli.js",
    ...cliArguments,
  ].join(" ");
}

/** The stub Node's log line for a CLI call: the release's node under the fake root. */
function nodeCall(sandbox: Sandbox, cliArguments: readonly string[]): string {
  return [
    "node",
    join(sandbox.root, NODE),
    "--disable-proto=delete",
    "dist/cli.js",
    ...cliArguments,
  ].join(" ");
}

function dropIn(sandbox: Sandbox): string | undefined {
  const path = join(sandbox.root, DROP_IN);
  return existsSync(path) ? readFileSync(path, "utf8") : undefined;
}

/** Makes the stub Node fail for a CLI command, as the server refusing it. */
function failCli(sandbox: Sandbox, command: string): void {
  answer(sandbox, "node", `[[ " $* " == *" dist/cli.js ${command} "* ]] && exit 1`);
}

/** Sets TARGET, a folder on a disk of its own, as the backup target. */
function setTarget(sandbox: Sandbox, env: Record<string, string> = {}): ScriptRun {
  makeFolder(sandbox, TARGET);
  return wrapper(sandbox, ["backup-target", TARGET], { ...ownDisk(sandbox), ...env });
}

/** An installed host whose unit already has the backup-target drop-in. */
function withDropIn(): Sandbox {
  const sandbox = installedHost();
  mkdirSync(join(sandbox.root, DROP_IN, ".."), { recursive: true });
  writeFileSync(join(sandbox.root, DROP_IN), `[Service]\nReadWritePaths=${TARGET}\n`);
  return sandbox;
}

describe("the CLI wrapper's service-user commands", () => {
  const commands: string[][] = [
    ["setup-link"],
    ["reset-admin", "alice"],
    ["backup"],
    ["backup", "--pre-update"],
    ["backup-target"],
    ["map-area"],
    ["map-area", "--country", "PL", "--detail", "full", "--world", "--yes"],
    ["map-area", "--box", "20.85,52.09,21.27,52.37"],
    ["files-folder"],
  ];

  it.each(commands)("runs %s through systemd-run with the service's sandbox and key", (...args) => {
    const sandbox = installedHost();
    const ran = wrapper(sandbox, args);
    expect(ran.status).toBe(0);
    expect(callsOf(sandbox, "systemd-run")).toEqual([serviceUserRun(args)]);
    expect(callsOf(sandbox, "node")).toEqual([nodeCall(sandbox, args)]);
  });

  it.each(commands)("leaves the credential out for %s when there is no key file", (...args) => {
    const sandbox = installedHost({ credential: false });
    expect(wrapper(sandbox, args).status).toBe(0);
    expect(callsOf(sandbox, "systemd-run")).toEqual([serviceUserRun(args, { credential: false })]);
  });

  // systemd hands a terminal on the unit's stdin to the service user, and fails the unit with
  // 208/STDIN where it can't, so the unit never gets the wrapper's own stdin.
  it.each(commands)("gives %s's unit an empty stdin, never the wrapper's", (...args) => {
    const sandbox = installedHost();
    answer(
      sandbox,
      "systemd-run",
      `IFS= read -r line && { echo "the unit read: $line" >&2; exit 9; }`,
    );
    const ran = runScript(sandbox, wrapperScript, args, { input: "the admin's terminal\n" });
    expect(ran.stderr).toBe("");
    expect(ran.status).toBe(0);
  });

  it("prints what the server's command prints", () => {
    const sandbox = installedHost();
    const ran = wrapper(sandbox, ["setup-link"]);
    expect(ran.stdout).toBe("https://home.example.org/setup#first-admin-token\n");
  });

  it("exits with the server command's status", () => {
    const sandbox = installedHost();
    answer(sandbox, "node", "exit 3");
    expect(wrapper(sandbox, ["reset-admin", "alice"]).status).toBe(3);
  });

  it.each([
    ["setup-link", "now"],
    ["reset-admin"],
    ["reset-admin", "alice", "bob"],
    ["reset-admin", ""],
    ["backup", "--full"],
    ["backup", "--pre-update", "again"],
    ["backup-target", "--all"],
    ["backup-target", TARGET, "--clear"],
    ["files-folder", "--all"],
    ["files-folder", FILES, "--data-folder"],
    ["restore"],
    ["restore", "a", "b"],
    ["map-area", "--country", "PL; rm -rf /"],
    ["map-area", "--box", "$(touch pwned)"],
  ])("refuses %j with the usage exit code, running nothing", (...args) => {
    const sandbox = installedHost();
    const ran = wrapper(sandbox, args);
    expect(ran.status).toBe(2);
    expect(ran.stderr).toContain("Usage: sudo nothomealone");
    expect(callsOf(sandbox, "systemd-run")).toEqual([]);
    expect(callsOf(sandbox, "node")).toEqual([]);
  });
});

describe("the CLI wrapper's help and refusals", () => {
  it.each<string[]>([[], ["help"], ["--help"]])(
    "prints the usage for %j and exits 2",
    (...args) => {
      const sandbox = installedHost();
      const ran = wrapper(sandbox, args);
      expect(ran.status).toBe(2);
      for (const command of [
        "setup-link",
        "reset-admin",
        "backup",
        "backup-target",
        "map-area",
        "files-folder",
        "restore",
        "update-from-ui",
        "update-recover",
        "update",
      ]) {
        expect(ran.stdout).toContain(`  ${command}`);
      }
    },
  );

  it.each([["drop-database"], ["ROOT_COMMANDS"], ["x[$(touch pwned)]"]])(
    "refuses the unknown command %s with the usage exit code",
    (command) => {
      const sandbox = installedHost();
      const ran = wrapper(sandbox, [command]);
      expect(ran.status).toBe(2);
      expect(ran.stderr).toContain(`unknown command: ${command}`);
      expect(ran.stderr).toContain("Usage: sudo nothomealone");
      expect(shimLog(sandbox)).toEqual([]);
    },
  );

  it.each([
    ["setup-link"],
    ["backup-target", TARGET],
    ["files-folder", "--data-folder"],
    ["restore", "/srv/archive.tar"],
    ["update-recover"],
  ])("refuses %s to anyone but root, running nothing", (...args) => {
    const sandbox = installedHost();
    makeFolder(sandbox, TARGET);
    const ran = wrapper(sandbox, args, { SHIM_UID: "1000", ...ownDisk(sandbox) });
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("run it as root");
    expect(shimLog(sandbox)).toEqual(["id -u"]);
  });
});

describe("backup-target <folder>", () => {
  it("gives the folder to the service user with mode 0700", () => {
    const sandbox = installedHost();
    expect(setTarget(sandbox).status).toBe(0);
    expect(ownerOf(sandbox, TARGET)).toBe("nothomealone:nothomealone");
    expect(statSync(join(sandbox.root, TARGET)).mode & 0o777).toBe(0o700);
  });

  it("has the server check the folder, with the folder writable in the sandbox", () => {
    const sandbox = installedHost();
    setTarget(sandbox);
    expect(callsOf(sandbox, "systemd-run")).toEqual([
      serviceUserRun(["backup-target", TARGET], { writable: TARGET }),
    ]);
  });

  it("writes the drop-in that makes the folder writable to the service, optional for an unplugged disk", () => {
    const sandbox = installedHost();
    setTarget(sandbox);
    expect(dropIn(sandbox)).toBe(
      "# Written by nothomealone backup-target; the service writes its backup archives here.\n" +
        `[Service]\nReadWritePaths=-${TARGET}\n`,
    );
    expect(statSync(join(sandbox.root, DROP_IN)).mode & 0o777).toBe(0o644);
    expect(statSync(join(sandbox.root, DROP_IN, "..")).mode & 0o777).toBe(0o755);
  });

  it("reloads systemd and restarts the running service", () => {
    const sandbox = installedHost();
    setTarget(sandbox, { SHIM_ACTIVE_UNITS: "nothomealone.service" });
    expect(callsOf(sandbox, "systemctl")).toEqual([
      "systemctl daemon-reload",
      "systemctl is-active --quiet nothomealone.service",
      "systemctl restart nothomealone.service",
    ]);
  });

  it("leaves a stopped service stopped", () => {
    const sandbox = installedHost();
    setTarget(sandbox);
    expect(callsOf(sandbox, "systemctl")).toEqual([
      "systemctl daemon-reload",
      "systemctl is-active --quiet nothomealone.service",
    ]);
  });

  it("accepts the folder with a trailing slash, as the same folder", () => {
    const sandbox = installedHost();
    makeFolder(sandbox, TARGET);
    const ran = wrapper(sandbox, ["backup-target", `${TARGET}/`], ownDisk(sandbox));
    expect(ran.status).toBe(0);
    expect(dropIn(sandbox)).toContain(`ReadWritePaths=-${TARGET}\n`);
  });

  it("refuses a folder on the data folder's disk, changing nothing", () => {
    const sandbox = installedHost();
    makeFolder(sandbox, TARGET);
    const ran = wrapper(sandbox, ["backup-target", TARGET]);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("mount the disk first");
    expect(callsOf(sandbox, "chown")).toEqual([]);
    expect(callsOf(sandbox, "systemd-run")).toEqual([]);
    expect(dropIn(sandbox)).toBeUndefined();
  });

  it("names the filesystems without Unix owners when the folder can't be given away", () => {
    const sandbox = installedHost();
    answer(
      sandbox,
      "chown",
      'echo "chown: changing ownership: Operation not permitted" >&2; exit 1',
    );
    const ran = setTarget(sandbox);
    expect(ran.status).toBe(1);
    for (const filesystem of ["vfat", "exfat", "NTFS", "uid=", "gid=", "ext4"]) {
      expect(ran.stderr).toContain(filesystem);
    }
    expect(callsOf(sandbox, "systemd-run")).toEqual([]);
    expect(dropIn(sandbox)).toBeUndefined();
  });

  it("writes no drop-in when the server refuses the folder", () => {
    const sandbox = installedHost();
    failCli(sandbox, "backup-target");
    const ran = setTarget(sandbox, { SHIM_ACTIVE_UNITS: "nothomealone.service" });
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("the unit is unchanged");
    expect(dropIn(sandbox)).toBeUndefined();
    expect(callsOf(sandbox, "systemctl")).toEqual([]);
  });

  // Every refusal of the folder itself exits 1, as any other refusal does; 2 is for a command or
  // arguments the wrapper doesn't take at all.
  it.each([
    ["a relative path", "backup-disk/nothomealone"],
    ["a path with ..", "/mnt/backup-disk/../backup-disk/nothomealone"],
    ["a path with .", "/mnt/./backup-disk/nothomealone"],
    ["a path with a space", "/mnt/backup disk"],
    ["the root", "/"],
    ["the data folder", DATA_DIR],
    ["a folder in the data folder", `${DATA_DIR}/backups`],
    ["a missing folder", "/mnt/elsewhere"],
  ])("refuses %s, changing nothing", (_, folder) => {
    const sandbox = installedHost();
    makeFolder(sandbox, TARGET);
    makeFolder(sandbox, `${DATA_DIR}/backups`);
    const ran = wrapper(sandbox, ["backup-target", folder], ownDisk(sandbox, folder));
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("Nothing changed.");
    expect(callsOf(sandbox, "chown")).toEqual([]);
    expect(callsOf(sandbox, "systemd-run")).toEqual([]);
    expect(dropIn(sandbox)).toBeUndefined();
  });
});

describe("backup-target --clear", () => {
  it("clears the target in the server, removes the drop-in and restarts the running service", () => {
    const sandbox = withDropIn();
    const ran = wrapper(sandbox, ["backup-target", "--clear"], {
      SHIM_ACTIVE_UNITS: "nothomealone.service",
    });
    expect(ran.status).toBe(0);
    expect(callsOf(sandbox, "systemd-run")).toEqual([serviceUserRun(["backup-target", "--clear"])]);
    expect(dropIn(sandbox)).toBeUndefined();
    expect(callsOf(sandbox, "systemctl")).toEqual([
      "systemctl daemon-reload",
      "systemctl is-active --quiet nothomealone.service",
      "systemctl restart nothomealone.service",
    ]);
  });

  it("keeps the drop-in when the server can't clear the target", () => {
    const sandbox = withDropIn();
    failCli(sandbox, "backup-target");
    const ran = wrapper(sandbox, ["backup-target", "--clear"]);
    expect(ran.status).toBe(1);
    expect(dropIn(sandbox)).toBe(`[Service]\nReadWritePaths=${TARGET}\n`);
    expect(callsOf(sandbox, "systemctl")).toEqual([]);
  });
});

function filesDropIn(sandbox: Sandbox): string | undefined {
  const path = join(sandbox.root, FILES_DROP_IN);
  return existsSync(path) ? readFileSync(path, "utf8") : undefined;
}

/** The files-folder drop-in's contents for the folders given, each optional, as the wrapper writes it. */
function filesDropInFor(...folders: string[]): string {
  return `${FILES_COMMENT}[Service]\n${folders.map((folder) => `ReadWritePaths=-${folder}\n`).join("")}`;
}

/** An installed host whose unit has a files-folder drop-in of the ReadWritePaths= lines given. */
function withFilesDropInLines(...lines: string[]): Sandbox {
  const sandbox = installedHost();
  mkdirSync(join(sandbox.root, FILES_DROP_IN, ".."), { recursive: true });
  writeFileSync(
    join(sandbox.root, FILES_DROP_IN),
    `${FILES_COMMENT}[Service]\n${lines.map((line) => `${line}\n`).join("")}`,
  );
  return sandbox;
}

/** An installed host whose unit has the files-folder drop-in for the folders given. */
function withFilesDropIn(...folders: string[]): Sandbox {
  return withFilesDropInLines(...folders.map((folder) => `ReadWritePaths=-${folder}`));
}

/** The text as one bash word, in single quotes. */
const quoted = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`;

/**
 * Makes the stub Node answer the server's files-folder command: `chosen` to the choice (a folder,
 * or --data-folder), and `settled` to the command alone, as after the restart.
 */
function filesFolderAnswers(sandbox: Sandbox, chosen: string, settled: string): void {
  answer(
    sandbox,
    "node",
    [
      `[[ " $* " == *" dist/cli.js files-folder "?* ]] && { printf '%s\\n' ${quoted(chosen)}; exit 0; }`,
      `[[ " $* " == *" dist/cli.js files-folder " ]] && { printf '%s\\n' ${quoted(settled)}; exit 0; }`,
    ].join("\n"),
  );
}

const pending = (inUse: string, wanted: string) => `${inUse}\nmoves to ${wanted} at the next start`;

const RESTARTED = [
  "systemctl daemon-reload",
  "systemctl is-active --quiet nothomealone.service",
  "systemctl restart nothomealone.service",
  "systemctl daemon-reload",
];

describe("the files folder's drop-in", () => {
  it("makes the files folder writable to every service-user command", () => {
    const sandbox = withFilesDropIn(FILES);
    expect(wrapper(sandbox, ["backup"]).status).toBe(0);
    expect(callsOf(sandbox, "systemd-run")).toEqual([
      serviceUserRun(["backup"], { filesFolders: [FILES] }),
    ]);
  });

  it("leaves out a line that isn't a plain absolute path", () => {
    const sandbox = withFilesDropInLines(
      "ReadWritePaths=-relative/files",
      "ReadWritePaths=/mnt/with space",
      // A line without the '-', as an earlier wrapper wrote it, is still read.
      `ReadWritePaths=${FILES}`,
    );
    expect(wrapper(sandbox, ["setup-link"]).status).toBe(0);
    expect(callsOf(sandbox, "systemd-run")).toEqual([
      serviceUserRun(["setup-link"], { filesFolders: [FILES] }),
    ]);
  });
});

describe("files-folder <folder>", () => {
  function moveRunning(sandbox: Sandbox, settled = FILES): ScriptRun {
    makeFolder(sandbox, FILES);
    filesFolderAnswers(sandbox, pending(DATA_DIR, FILES), settled);
    return wrapper(sandbox, ["files-folder", FILES], { SHIM_ACTIVE_UNITS: "nothomealone.service" });
  }

  it("gives the folder to the service user with mode 0700", () => {
    const sandbox = installedHost();
    expect(moveRunning(sandbox).status).toBe(0);
    expect(ownerOf(sandbox, FILES)).toBe("nothomealone:nothomealone");
    expect(statSync(join(sandbox.root, FILES)).mode & 0o777).toBe(0o700);
  });

  it("has the server keep the folder, restarts the service to move the files, and checks them", () => {
    const sandbox = installedHost();
    const ran = moveRunning(sandbox);
    expect(ran.status, ran.stderr).toBe(0);
    expect(callsOf(sandbox, "systemd-run")).toEqual([
      serviceUserRun(["files-folder", FILES], { writable: FILES }),
      serviceUserRun(["files-folder"], { filesFolders: [FILES] }),
    ]);
    expect(callsOf(sandbox, "systemctl")).toEqual(RESTARTED);
    // The shim's is-active prints "active" first, as systemctl does without --quiet.
    expect(ran.stdout.endsWith(`\n${FILES}\n`)).toBe(true);
  });

  it("leaves the drop-in making only the new folder writable, once the files are in it", () => {
    const sandbox = withFilesDropIn("/mnt/old/files");
    moveRunning(sandbox);
    expect(filesDropIn(sandbox)).toBe(filesDropInFor(FILES));
    expect(statSync(join(sandbox.root, FILES_DROP_IN)).mode & 0o777).toBe(0o644);
  });

  it("keeps the old folder writable when the restart didn't move the files", () => {
    const sandbox = withFilesDropIn("/mnt/old/files");
    const ran = moveRunning(sandbox, pending("/mnt/old/files", FILES));
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(`the files are not in ${FILES} after the restart`);
    expect(ran.stderr).toContain("journalctl -u nothomealone.service");
    expect(filesDropIn(sandbox)).toBe(filesDropInFor("/mnt/old/files", FILES));
  });

  it("leaves a stopped service stopped, both folders writable, to move at its next start", () => {
    const sandbox = withFilesDropIn("/mnt/old/files");
    makeFolder(sandbox, FILES);
    filesFolderAnswers(sandbox, pending("/mnt/old/files", FILES), "unused");
    const ran = wrapper(sandbox, ["files-folder", FILES]);
    expect(ran.status).toBe(0);
    expect(ran.stdout).toContain("Run this command again");
    expect(callsOf(sandbox, "systemctl")).toEqual([
      "systemctl daemon-reload",
      "systemctl is-active --quiet nothomealone.service",
    ]);
    expect(filesDropIn(sandbox)).toBe(filesDropInFor("/mnt/old/files", FILES));
  });

  it("only narrows the drop-in, with no restart, when the files are in the folder already", () => {
    const sandbox = withFilesDropIn("/mnt/old/files", FILES);
    makeFolder(sandbox, FILES);
    filesFolderAnswers(sandbox, FILES, "unused");
    const ran = wrapper(sandbox, ["files-folder", FILES], {
      SHIM_ACTIVE_UNITS: "nothomealone.service",
    });
    expect(ran.status).toBe(0);
    expect(ran.stdout).toBe(`${FILES}\n`);
    expect(callsOf(sandbox, "systemctl")).toEqual(["systemctl daemon-reload"]);
    expect(filesDropIn(sandbox)).toBe(filesDropInFor(FILES));
  });

  it("restarts the running service to write the folder the files are in, when the drop-in lacked it", () => {
    const sandbox = withFilesDropIn("/mnt/old/files");
    makeFolder(sandbox, FILES);
    filesFolderAnswers(sandbox, FILES, "unused");
    const ran = wrapper(sandbox, ["files-folder", FILES], {
      SHIM_ACTIVE_UNITS: "nothomealone.service",
    });
    expect(ran.status, ran.stderr).toBe(0);
    expect(ran.stdout.endsWith(`\n${FILES}\n`)).toBe(true);
    expect(callsOf(sandbox, "systemd-run")).toEqual([
      serviceUserRun(["files-folder", FILES], {
        filesFolders: ["/mnt/old/files"],
        writable: FILES,
      }),
    ]);
    expect(callsOf(sandbox, "systemctl")).toEqual(RESTARTED);
    expect(filesDropIn(sandbox)).toBe(filesDropInFor(FILES));
  });

  it("refuses a folder holding other files, changing nothing", () => {
    const sandbox = installedHost();
    makeFolder(sandbox, FILES);
    writeFileSync(join(sandbox.root, FILES, "notes.txt"), "mine\n");
    filesFolderAnswers(sandbox, pending(DATA_DIR, FILES), FILES);
    const ran = wrapper(sandbox, ["files-folder", FILES], {
      SHIM_ACTIVE_UNITS: "nothomealone.service",
    });
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(`${FILES} holds other files`);
    expect(ran.stderr).toContain("Nothing changed.");
    expect(callsOf(sandbox, "chown")).toEqual([]);
    expect(callsOf(sandbox, "systemd-run")).toEqual([]);
    expect(callsOf(sandbox, "systemctl")).toEqual([]);
    expect(filesDropIn(sandbox)).toBeUndefined();
  });

  it.each([
    ["only a fresh disk's lost+found", ["lost+found/"]],
    ["the files of an earlier move", [".nothomealone-files", "notes.txt"]],
  ])("accepts a folder holding %s", (_, entries) => {
    const sandbox = installedHost();
    makeFolder(sandbox, FILES);
    for (const entry of entries) {
      if (entry.endsWith("/")) makeFolder(sandbox, `${FILES}/${entry}`);
      else writeFileSync(join(sandbox.root, FILES, entry), "");
    }
    filesFolderAnswers(sandbox, pending(DATA_DIR, FILES), FILES);
    const ran = wrapper(sandbox, ["files-folder", FILES], {
      SHIM_ACTIVE_UNITS: "nothomealone.service",
    });
    expect(ran.status, ran.stderr).toBe(0);
    expect(ownerOf(sandbox, FILES)).toBe("nothomealone:nothomealone");
    expect(filesDropIn(sandbox)).toBe(filesDropInFor(FILES));
  });

  it.each([
    ["/home", "/home/alice/nothomealone-files"],
    ["/tmp", "/tmp/nothomealone-files"],
  ])("refuses a folder under %s, hidden from the service, changing nothing", (hidden, folder) => {
    const sandbox = installedHost();
    makeFolder(sandbox, folder);
    filesFolderAnswers(sandbox, pending(DATA_DIR, folder), folder);
    const ran = wrapper(sandbox, ["files-folder", folder], {
      SHIM_ACTIVE_UNITS: "nothomealone.service",
    });
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(`can't keep its files under ${hidden}`);
    expect(ran.stderr).toContain("Nothing changed.");
    expect(callsOf(sandbox, "chown")).toEqual([]);
    expect(callsOf(sandbox, "systemd-run")).toEqual([]);
    expect(callsOf(sandbox, "systemctl")).toEqual([]);
    expect(filesDropIn(sandbox)).toBeUndefined();
  });

  it("writes no drop-in when the server refuses the folder", () => {
    const sandbox = installedHost();
    makeFolder(sandbox, FILES);
    failCli(sandbox, `files-folder ${FILES}`);
    const ran = wrapper(sandbox, ["files-folder", FILES], {
      SHIM_ACTIVE_UNITS: "nothomealone.service",
    });
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("the unit is unchanged");
    expect(filesDropIn(sandbox)).toBeUndefined();
    expect(callsOf(sandbox, "systemctl")).toEqual([]);
  });

  it.each([
    ["a relative path", "disk/nothomealone-files"],
    ["a path with ..", "/mnt/disk/../disk/nothomealone-files"],
    ["the root", "/"],
    ["the data folder", DATA_DIR],
    ["a folder in the data folder", `${DATA_DIR}/files`],
    ["a missing folder", "/mnt/elsewhere"],
  ])("refuses %s, changing nothing", (_, folder) => {
    const sandbox = installedHost();
    makeFolder(sandbox, `${DATA_DIR}/files`);
    const ran = wrapper(sandbox, ["files-folder", folder]);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("Nothing changed.");
    expect(callsOf(sandbox, "chown")).toEqual([]);
    expect(callsOf(sandbox, "systemd-run")).toEqual([]);
    expect(filesDropIn(sandbox)).toBeUndefined();
  });
});

describe("files-folder --data-folder", () => {
  it("moves the files back at a restart, then removes the drop-in", () => {
    const sandbox = withFilesDropIn(FILES);
    filesFolderAnswers(sandbox, pending(FILES, DATA_DIR), DATA_DIR);
    const ran = wrapper(sandbox, ["files-folder", "--data-folder"], {
      SHIM_ACTIVE_UNITS: "nothomealone.service",
    });
    expect(ran.status, ran.stderr).toBe(0);
    expect(callsOf(sandbox, "systemd-run")).toEqual([
      serviceUserRun(["files-folder", "--data-folder"], { filesFolders: [FILES] }),
      serviceUserRun(["files-folder"], { filesFolders: [FILES] }),
    ]);
    expect(callsOf(sandbox, "systemctl")).toEqual(RESTARTED);
    expect(filesDropIn(sandbox)).toBeUndefined();
  });

  it("keeps the drop-in when the restart didn't move the files back", () => {
    const sandbox = withFilesDropIn(FILES);
    filesFolderAnswers(sandbox, pending(FILES, DATA_DIR), pending(FILES, DATA_DIR));
    const ran = wrapper(sandbox, ["files-folder", "--data-folder"], {
      SHIM_ACTIVE_UNITS: "nothomealone.service",
    });
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(`the files are not in ${DATA_DIR} after the restart`);
    expect(filesDropIn(sandbox)).toBe(filesDropInFor(FILES));
  });

  it("keeps the drop-in when the server can't move the files back", () => {
    const sandbox = withFilesDropIn(FILES);
    failCli(sandbox, "files-folder --data-folder");
    const ran = wrapper(sandbox, ["files-folder", "--data-folder"]);
    expect(ran.status).toBe(1);
    expect(filesDropIn(sandbox)).toBe(filesDropInFor(FILES));
    expect(callsOf(sandbox, "systemctl")).toEqual([]);
  });
});

describe("restore", () => {
  it("runs the release's Node as root in the server folder, with the source's absolute path", () => {
    const sandbox = installedHost();
    writeFileSync(join(sandbox.work, "nothomealone-backup.tar"), "tar\n");
    // Not yet absolute in form: the wrapper resolves it, as the server runs in its own folder.
    const archive = `${sandbox.work}/root/../nothomealone-backup.tar`;
    answer(sandbox, "node", 'echo "cwd=$PWD"');
    const ran = wrapper(sandbox, ["restore", archive]);
    expect(ran.status).toBe(0);
    expect(ran.stdout).toBe(`cwd=${join(sandbox.root, SERVER_DIR)}\n`);
    expect(callsOf(sandbox, "systemd-run")).toEqual([]);
    expect(callsOf(sandbox, "node")).toEqual([
      nodeCall(sandbox, ["restore", join(sandbox.work, "nothomealone-backup.tar")]),
    ]);
  });

  it("passes a snapshot's bare name on, for the server to find in backups/", () => {
    const sandbox = installedHost();
    const ran = wrapper(sandbox, ["restore", "daily-20261213T020000000Z"]);
    expect(ran.status).toBe(0);
    expect(callsOf(sandbox, "node")).toEqual([
      nodeCall(sandbox, ["restore", "daily-20261213T020000000Z"]),
    ]);
  });

  it("exits with the restore's status", () => {
    const sandbox = installedHost();
    answer(sandbox, "node", "exit 1");
    expect(wrapper(sandbox, ["restore", "daily-20261213T020000000Z"]).status).toBe(1);
  });

  it("refuses a path that doesn't exist, running nothing", () => {
    const sandbox = installedHost();
    const ran = wrapper(sandbox, ["restore", join(sandbox.work, "missing.tar")]);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("there is no");
    expect(callsOf(sandbox, "node")).toEqual([]);
  });
});

const MARKER = "/etc/nothomealone/update-from-ui-off";
const RULE = "/etc/polkit-1/rules.d/50-nothomealone-update.rules";
const RULE_SOURCE = "/usr/lib/nothomealone/50-nothomealone-update.rules";
const HELPER_MAIN = "/usr/lib/nothomealone/helper/main.js";
const RULE_TEXT = "polkit.addRule(function (action, subject) {});\n";

/** An installed host with the helper and its rule, as the installer leaves it. */
function hostWithHelper(): Sandbox {
  const sandbox = installedHost();
  for (const [path, text] of [
    [RULE_SOURCE, RULE_TEXT],
    [RULE, RULE_TEXT],
    [HELPER_MAIN, "// stand-in\n"],
  ] as const) {
    mkdirSync(join(sandbox.root, path, ".."), { recursive: true });
    writeFileSync(join(sandbox.root, path), text);
  }
  return sandbox;
}

function present(sandbox: Sandbox, path: string): boolean {
  return existsSync(join(sandbox.root, path));
}

describe("update-from-ui", () => {
  it("prints on while the rule is in place", () => {
    const sandbox = hostWithHelper();
    const ran = wrapper(sandbox, ["update-from-ui"]);
    expect(ran.status).toBe(0);
    expect(ran.stdout).toBe("on\n");
  });

  it("off writes the marker, root's 0644, and removes the rule", () => {
    const sandbox = hostWithHelper();
    const ran = wrapper(sandbox, ["update-from-ui", "off"]);
    expect(ran.status).toBe(0);
    expect(ran.stdout).toBe("Updates from Settings are off.\n");
    expect(present(sandbox, RULE)).toBe(false);
    expect(statSync(join(sandbox.root, MARKER)).mode & 0o777).toBe(0o644);
    expect(ownerOf(sandbox, MARKER)).toBe("root:root");
    expect(present(sandbox, RULE_SOURCE)).toBe(true);
    expect(wrapper(sandbox, ["update-from-ui"]).stdout).toBe("off\n");
  });

  it("off twice leaves it off", () => {
    const sandbox = hostWithHelper();
    wrapper(sandbox, ["update-from-ui", "off"]);
    expect(wrapper(sandbox, ["update-from-ui", "off"]).status).toBe(0);
    expect(present(sandbox, MARKER)).toBe(true);
    expect(present(sandbox, RULE)).toBe(false);
  });

  it("on removes the marker and puts the installer's rule back, root's 0644", () => {
    const sandbox = hostWithHelper();
    wrapper(sandbox, ["update-from-ui", "off"]);
    const ran = wrapper(sandbox, ["update-from-ui", "on"]);
    expect(ran.status).toBe(0);
    expect(ran.stdout).toBe("Updates from Settings are on.\n");
    expect(present(sandbox, MARKER)).toBe(false);
    expect(readFileSync(join(sandbox.root, RULE), "utf8")).toBe(RULE_TEXT);
    expect(statSync(join(sandbox.root, RULE)).mode & 0o777).toBe(0o644);
    expect(ownerOf(sandbox, RULE)).toBe("root:root");
    expect(wrapper(sandbox, ["update-from-ui"]).stdout).toBe("on\n");
  });

  it("says how to put back a rule that is missing", () => {
    const sandbox = hostWithHelper();
    rmSync(join(sandbox.root, RULE));
    expect(wrapper(sandbox, ["update-from-ui"]).stdout).toContain(
      "off: the polkit rule /etc/polkit-1/rules.d/50-nothomealone-update.rules is missing",
    );
  });

  it("on refuses without the installer's copy of the rule, changing nothing", () => {
    const sandbox = hostWithHelper();
    wrapper(sandbox, ["update-from-ui", "off"]);
    rmSync(join(sandbox.root, RULE_SOURCE));
    const ran = wrapper(sandbox, ["update-from-ui", "on"]);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(`there is no ${RULE_SOURCE}`);
    expect(present(sandbox, MARKER)).toBe(true);
    expect(present(sandbox, RULE)).toBe(false);
  });

  it.each([[["yes"]], [["on", "off"]]])("refuses %j with the usage exit code", (args) => {
    const sandbox = hostWithHelper();
    const ran = wrapper(sandbox, ["update-from-ui", ...args]);
    expect(ran.status).toBe(2);
    expect(ran.stderr).toContain("update-from-ui takes on, off or nothing.");
    expect(present(sandbox, RULE)).toBe(true);
  });

  it("refuses anyone but root, changing nothing", () => {
    const sandbox = hostWithHelper();
    const ran = wrapper(sandbox, ["update-from-ui", "off"], { SHIM_UID: "1000" });
    expect(ran.status).toBe(1);
    expect(present(sandbox, RULE)).toBe(true);
    expect(present(sandbox, MARKER)).toBe(false);
  });
});

describe("update-recover", () => {
  it("runs the helper's recover with the release's Node, as root", () => {
    const sandbox = hostWithHelper();
    answer(sandbox, "node", 'echo "nothing to recover"');
    const ran = wrapper(sandbox, ["update-recover"]);
    expect(ran.status).toBe(0);
    expect(ran.stdout).toBe("nothing to recover\n");
    expect(callsOf(sandbox, "systemctl")).toEqual([
      "systemctl is-active -- nothomealone-update.service",
      "systemctl is-active -- nothomealone-update-apply.service",
    ]);
    expect(callsOf(sandbox, "node")).toEqual([
      `node ${join(sandbox.root, NODE)} --disable-proto=delete ${HELPER_MAIN} recover`,
    ]);
  });

  it("exits with the helper's status", () => {
    const sandbox = hostWithHelper();
    answer(sandbox, "node", "exit 1");
    expect(wrapper(sandbox, ["update-recover"]).status).toBe(1);
  });

  it.each([
    ["nothomealone-update.service", "active"],
    ["nothomealone-update-apply.service", "activating"],
    ["nothomealone-update-apply.service", "deactivating"],
  ])("refuses while %s is %s, running nothing", (unit, state) => {
    const sandbox = hostWithHelper();
    answer(
      sandbox,
      "systemctl",
      `[[ "\${1:-}" == is-active && "\${3:-}" == ${unit} ]] && { echo ${state}; exit 3; }`,
    );
    const ran = wrapper(sandbox, ["update-recover"]);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(`${unit} is ${state}: wait for the update to end`);
    expect(callsOf(sandbox, "node")).toEqual([]);
  });

  it("refuses on a host without the helper", () => {
    const sandbox = installedHost();
    const ran = wrapper(sandbox, ["update-recover"]);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(`there is no ${HELPER_MAIN}`);
    expect(callsOf(sandbox, "node")).toEqual([]);
  });

  it("refuses arguments with the usage exit code", () => {
    const sandbox = hostWithHelper();
    const ran = wrapper(sandbox, ["update-recover", "--force"]);
    expect(ran.status).toBe(2);
    expect(callsOf(sandbox, "node")).toEqual([]);
  });
});

const RELEASE_DIR = "/opt/nothomealone/current";
const RELEASES = "owner/nothomealone/releases";
const LATEST_CALL = `curl --proto =https --tlsv1.2 -fsS -o /dev/null -w %{redirect_url} https://github.com/${RELEASES}/latest`;
const LIST_URL = "https://api.github.com/repos/owner/nothomealone/releases?per_page=100";
/** The downloaded install.sh: logs how it was run, then exits with SHIM_INSTALLER_EXIT (0). */
const INSTALLER =
  'printf \'install.sh%s\\n\' "$(printf \' %s\' "$@")" >> "$SHIM_LOG"\nexit "${SHIM_INSTALLER_EXIT:-0}"\n';

/** A host with the helper, release `installed` from owner/nothomealone, and an empty TMPDIR. */
function hostForUpdate(installed = "1.2.0"): Sandbox {
  const sandbox = hostWithHelper();
  writeFileSync(join(sandbox.root, RELEASE_DIR, "VERSION"), `${installed}\n`);
  writeFileSync(join(sandbox.root, RELEASE_DIR, "REPOSITORY"), "owner/nothomealone\n");
  mkdirSync(join(sandbox.work, "tmp"));
  return sandbox;
}

/** Publishes the release's SHA256SUMS, its signature and install.sh under download/<tag>/. */
function publish(sandbox: Sandbox, tag: string, installer = INSTALLER): void {
  const folder = join(sandbox.work, "downloads", RELEASES, "download", tag);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "SHA256SUMS"), "sums\n");
  writeFileSync(join(folder, "SHA256SUMS.sig"), "signature\n");
  writeFileSync(join(folder, "install.sh"), installer);
}

/** Makes releases/latest redirect to the URL, as GitHub's does to the latest release's tag. */
function latestLeadsTo(sandbox: Sandbox, location: string): void {
  const folder = join(sandbox.work, "downloads", RELEASES);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "latest.redirect"), location);
}

/** Publishes the release under its tag and makes it the latest. */
function publishLatest(sandbox: Sandbox, tag: string): void {
  publish(sandbox, tag);
  latestLeadsTo(sandbox, `https://github.com/${RELEASES}/tag/${tag}`);
}

/** Writes GitHub's API list of releases, newest first, with the keys the wrapper reads. */
function listReleases(
  sandbox: Sandbox,
  releases: readonly { readonly tag: string; readonly draft?: boolean }[],
): void {
  const folder = join(sandbox.work, "downloads/repos/owner/nothomealone");
  mkdirSync(folder, { recursive: true });
  const listed = releases.map((release, index) => ({
    id: index + 1,
    author: { login: "owner" },
    tag_name: release.tag,
    name: release.tag,
    draft: release.draft ?? false,
    prerelease: false,
    assets: [{ name: "install.sh" }],
    body: `Release notes that quote "tag_name": "v9.9.9".`,
  }));
  writeFileSync(join(folder, "releases"), JSON.stringify(listed));
}

/** Makes the helper's check-installer print the version, or refuse the files with no version. */
function helperReads(sandbox: Sandbox, version: string | null): void {
  answer(
    sandbox,
    "node",
    version === null
      ? `[[ " $* " == *" check-installer "* ]] && { echo "install.sh doesn't match SHA256SUMS" >&2; exit 1; }`
      : `[[ " $* " == *" check-installer "* ]] && { echo ${version}; exit 0; }`,
  );
}

function update(sandbox: Sandbox, args: readonly string[] = []): ScriptRun {
  return wrapper(sandbox, ["update", ...args], {
    SHIM_DOWNLOADS: join(sandbox.work, "downloads"),
    TMPDIR: join(sandbox.work, "tmp"),
  });
}

function installerRuns(sandbox: Sandbox): string[] {
  return shimLog(sandbox).filter((line) => line.startsWith("install.sh"));
}

describe("update", () => {
  it("has the helper check the latest release's install.sh, then runs it for that version", () => {
    const sandbox = hostForUpdate();
    publishLatest(sandbox, "v1.3.0");
    helperReads(sandbox, "1.3.0");
    const ran = update(sandbox, ["--yes", "--public-origin", "https://home.example.org"]);
    expect(ran.status).toBe(0);
    expect(ran.stderr).toContain("Updating NotHomeAlone from 1.2.0 to 1.3.0");
    const helperCall = callsOf(sandbox, "node");
    expect(helperCall).toHaveLength(1);
    expect(helperCall[0]).toMatch(
      new RegExp(`^node \\S+ --disable-proto=delete ${HELPER_MAIN} check-installer \\S+$`),
    );
    expect(installerRuns(sandbox)).toEqual([
      "install.sh --version 1.3.0 --yes --public-origin https://home.example.org",
    ]);
  });

  it("downloads over HTTPS only, every file from the latest release's tag", () => {
    const sandbox = hostForUpdate();
    publishLatest(sandbox, "v1.3.0");
    helperReads(sandbox, "1.3.0");
    update(sandbox);
    const downloads = callsOf(sandbox, "curl");
    expect(downloads[0]).toBe(LATEST_CALL);
    expect(downloads.slice(1).map((line) => line.split(" ").at(-1))).toEqual(
      ["SHA256SUMS", "SHA256SUMS.sig", "install.sh"].map(
        (name) => `https://github.com/${RELEASES}/download/v1.3.0/${name}`,
      ),
    );
    for (const line of downloads) expect(line).toContain("--proto =https");
  });

  it("passes the latest release's combined tag on to its install.sh", () => {
    const sandbox = hostForUpdate();
    publishLatest(sandbox, "web-1.3.0_mobile-0.4.0");
    helperReads(sandbox, "1.3.0");
    const ran = update(sandbox, ["--yes"]);
    expect(ran.status).toBe(0);
    for (const line of callsOf(sandbox, "curl").slice(1)) {
      expect(line).toContain(`/${RELEASES}/download/web-1.3.0_mobile-0.4.0/`);
    }
    expect(installerRuns(sandbox)).toEqual([
      "install.sh --tag web-1.3.0_mobile-0.4.0 --version 1.3.0 --yes",
    ]);
  });

  it.each([
    ["leads to no tag", `https://github.com/${RELEASES}`],
    ["leads to a tag that isn't a release's", `https://github.com/${RELEASES}/tag/nightly`],
  ])("refuses when releases/latest %s, running nothing", (_, location) => {
    const sandbox = hostForUpdate();
    latestLeadsTo(sandbox, location);
    const ran = update(sandbox);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("leads to no release's tag");
    expect(callsOf(sandbox, "curl")).toEqual([LATEST_CALL]);
    expect(callsOf(sandbox, "node")).toEqual([]);
  });

  it("installs the version named, a prerelease too", () => {
    const sandbox = hostForUpdate();
    listReleases(sandbox, [{ tag: "v1.4.0" }, { tag: "v1.4.0-rc.1" }]);
    publish(sandbox, "v1.4.0-rc.1");
    helperReads(sandbox, "1.4.0-rc.1");
    const ran = update(sandbox, ["--version", "1.4.0-rc.1"]);
    expect(ran.status).toBe(0);
    expect(callsOf(sandbox, "curl")[0]).toMatch(
      /^curl --proto =https --tlsv1\.2 -fsSL --max-filesize 16777216 -o \S+ /,
    );
    expect(callsOf(sandbox, "curl")[0]?.split(" ").at(-1)).toBe(LIST_URL);
    expect(installerRuns(sandbox)).toEqual(["install.sh --version 1.4.0-rc.1"]);
  });

  it("installs the newest release of the version named, drafts left out", () => {
    const sandbox = hostForUpdate();
    listReleases(sandbox, [
      { tag: "web-1.4.0_mobile-0.5.0", draft: true },
      { tag: "web-1.4.1_mobile-0.4.1" },
      { tag: "web-1.4.0_mobile-0.4.1" },
      { tag: "web-1.4.0_mobile-0.4.0" },
      { tag: "v1.4.0" },
    ]);
    publish(sandbox, "web-1.4.0_mobile-0.4.1");
    helperReads(sandbox, "1.4.0");
    const ran = update(sandbox, ["--version", "1.4.0"]);
    expect(ran.status).toBe(0);
    expect(installerRuns(sandbox)).toEqual([
      "install.sh --tag web-1.4.0_mobile-0.4.1 --version 1.4.0",
    ]);
  });

  it("refuses a version no release has, running nothing", () => {
    const sandbox = hostForUpdate();
    listReleases(sandbox, [{ tag: "v1.4.0", draft: true }, { tag: "web-1.4.0.1_mobile-0.4.0" }]);
    publish(sandbox, "v1.4.0");
    const ran = update(sandbox, ["--version", "1.4.0"]);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("there is no release of version 1.4.0 among the 100 newest");
    expect(callsOf(sandbox, "curl")).toHaveLength(1);
    expect(callsOf(sandbox, "node")).toEqual([]);
  });

  it("refuses a version when the releases can't be listed", () => {
    const sandbox = hostForUpdate();
    const ran = update(sandbox, ["--version", "1.4.0"]);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(`could not list the releases at ${LIST_URL}`);
    expect(readdirSync(join(sandbox.work, "tmp"))).toEqual([]);
  });

  it("with the latest release installed, says it is up to date and runs nothing", () => {
    const sandbox = hostForUpdate("1.3.0");
    publishLatest(sandbox, "v1.3.0");
    helperReads(sandbox, "1.3.0");
    const ran = update(sandbox);
    expect(ran.status).toBe(0);
    expect(ran.stdout).toBe(
      "NotHomeAlone 1.3.0 is up to date: the latest release is 1.3.0. Nothing changed.\n",
    );
    expect(installerRuns(sandbox)).toEqual([]);
  });

  it.each([
    ["1.3.0", "1.2.9"],
    ["1.4.0-beta.1", "1.3.0"],
  ])(
    "with %s installed and %s the latest, says the installed one is newer and runs nothing",
    (installed, latest) => {
      const sandbox = hostForUpdate(installed);
      publishLatest(sandbox, `v${latest}`);
      helperReads(sandbox, latest);
      const ran = update(sandbox);
      expect(ran.status).toBe(0);
      expect(ran.stdout).toBe(
        `NotHomeAlone ${installed} is newer than the latest release ${latest}; an older release is not installed by default. Nothing changed.\n`,
      );
      expect(installerRuns(sandbox)).toEqual([]);
    },
  );

  it("takes a release as newer than its own prereleases", () => {
    const sandbox = hostForUpdate("1.3.0-rc.2");
    publishLatest(sandbox, "v1.3.0");
    helperReads(sandbox, "1.3.0");
    expect(update(sandbox).status).toBe(0);
    expect(installerRuns(sandbox)).toEqual(["install.sh --version 1.3.0"]);
  });

  it("runs nothing when the version named is the installed one", () => {
    const sandbox = hostForUpdate("1.3.0");
    listReleases(sandbox, [{ tag: "v1.3.0" }]);
    publish(sandbox, "v1.3.0");
    helperReads(sandbox, "1.3.0");
    const ran = update(sandbox, ["--version", "1.3.0"]);
    expect(ran.status).toBe(0);
    expect(ran.stdout).toBe("NotHomeAlone 1.3.0 is installed already. Nothing changed.\n");
    expect(installerRuns(sandbox)).toEqual([]);
  });

  it("never runs an install.sh the helper refuses", () => {
    const sandbox = hostForUpdate();
    publishLatest(sandbox, "v1.3.0");
    helperReads(sandbox, null);
    const ran = update(sandbox);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("install.sh doesn't match SHA256SUMS");
    expect(ran.stderr).toContain("can't be trusted, so it wasn't run. Nothing changed.");
    expect(installerRuns(sandbox)).toEqual([]);
  });

  it("refuses a release whose SHA256SUMS lists another version than the one named", () => {
    const sandbox = hostForUpdate();
    listReleases(sandbox, [{ tag: "v1.4.0" }]);
    publish(sandbox, "v1.4.0");
    helperReads(sandbox, "1.3.0");
    const ran = update(sandbox, ["--version", "1.4.0"]);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("release 1.4.0's SHA256SUMS lists version 1.3.0");
    expect(installerRuns(sandbox)).toEqual([]);
  });

  it("refuses when releases/latest can't be asked, running nothing", () => {
    const sandbox = hostForUpdate();
    const ran = update(sandbox);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("which release is the latest");
    expect(callsOf(sandbox, "node")).toEqual([]);
  });

  it("refuses when a download fails, running nothing", () => {
    const sandbox = hostForUpdate();
    latestLeadsTo(sandbox, `https://github.com/${RELEASES}/tag/v1.3.0`);
    const ran = update(sandbox);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(
      `could not download https://github.com/${RELEASES}/download/v1.3.0/SHA256SUMS`,
    );
    expect(callsOf(sandbox, "node")).toEqual([]);
  });

  it("exits with the installer's status and leaves no downloads behind", () => {
    const sandbox = hostForUpdate();
    publishLatest(sandbox, "v1.3.0");
    helperReads(sandbox, "1.3.0");
    const ran = wrapper(sandbox, ["update"], {
      SHIM_DOWNLOADS: join(sandbox.work, "downloads"),
      TMPDIR: join(sandbox.work, "tmp"),
      SHIM_INSTALLER_EXIT: "3",
    });
    expect(ran.status).toBe(3);
    expect(readdirSync(join(sandbox.work, "tmp"))).toEqual([]);
  });

  it.each([
    [["--version"], "--version needs a version"],
    [["--version", "latest"], '"latest" is not a version such as 1.2.3.'],
    [["--uninstall"], "update doesn't take --uninstall"],
  ])("refuses %j with the usage exit code, downloading nothing", (args, message) => {
    const sandbox = hostForUpdate();
    const ran = update(sandbox, args);
    expect(ran.status).toBe(2);
    expect(ran.stderr).toContain(message);
    expect(callsOf(sandbox, "curl")).toEqual([]);
  });

  it.each([
    ["VERSION", "there is no /opt/nothomealone/current/VERSION"],
    ["REPOSITORY", "there is no /opt/nothomealone/current/REPOSITORY"],
  ])("refuses on a release without %s, downloading nothing", (file, message) => {
    const sandbox = hostForUpdate();
    rmSync(join(sandbox.root, RELEASE_DIR, file));
    const ran = update(sandbox);
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(message);
    expect(callsOf(sandbox, "curl")).toEqual([]);
  });

  it("refuses a REPOSITORY that names no owner/name", () => {
    const sandbox = hostForUpdate();
    writeFileSync(join(sandbox.root, RELEASE_DIR, "REPOSITORY"), "evil.example/x/y\n");
    const ran = update(sandbox);
    expect(ran.status).toBe(1);
    expect(callsOf(sandbox, "curl")).toEqual([]);
  });

  it("refuses anyone but root", () => {
    const sandbox = hostForUpdate();
    const ran = wrapper(sandbox, ["update"], { SHIM_UID: "1000" });
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("run it as root");
    expect(shimLog(sandbox)).toEqual(["id -u"]);
  });
});
