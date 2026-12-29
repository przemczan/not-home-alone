// Runs the install scripts in a fake root without root rights: every path they touch is under
// NOTHOMEALONE_ROOT, prompts read NOTHOMEALONE_TTY, and the system commands they call are shims
// on PATH that log their argv and answer as a test sets them.
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
export const deployFolder = join(repositoryRoot, "deploy");
export const installerScript = join(deployFolder, "installer/install.sh");
export const bootstrapScript = join(deployFolder, "installer/bootstrap.sh");
export const wrapperScript = join(deployFolder, "bin/nothomealone");

/** The system commands the scripts call by name, each replaced by a shim. */
export const shimmedCommands = [
  "id",
  "uname",
  "dpkg",
  "systemctl",
  "systemd-sysusers",
  "systemd-run",
  "systemd-analyze",
  "pkcheck",
  "git",
  "getconf",
  "df",
  "stat",
  "chown",
  "userdel",
  "groupdel",
  "apt-get",
  "dnf",
  "caddy",
  "curl",
] as const;
export type ShimmedCommand = (typeof shimmedCommands)[number] | "node";

/**
 * What a shim does when the test gives it no answer of its own. Each is a bash snippet run with the
 * shim's argv as "$@", after the shim logged it.
 *
 * - `id -u` says root; `SHIM_UID` changes it.
 * - `uname -m` answers `SHIM_MACHINE` (x86_64); `dpkg --print-architecture` `SHIM_DPKG_ARCH` (amd64).
 * - `systemctl --version` answers `SHIM_SYSTEMD_VERSION` (256); `is-active <unit>` succeeds for the
 *   units `SHIM_ACTIVE_UNITS` lists (space-separated); `list-units` prints those that match its
 *   patterns, one per line; anything else succeeds silently.
 * - `getconf GNU_LIBC_VERSION` answers `glibc 2.41`, or fails when `SHIM_LIBC` is `musl`.
 * - `df -Pk <path>` prints POSIX output with `SHIM_DF_AVAILABLE_KB` (100 GB) available.
 * - `chown [-R] owner path…` records each path's owner in the ledger, as root can't be had.
 * - `stat` is the real one, but `%U %G %u %g` answer the ledger's owner (root by default) and `%d`
 *   answers `SHIM_DEVICES` (`path=device` pairs, `;`-separated, the longest prefix winning).
 * - `systemd-analyze security <unit>` prints the exposure `SHIM_EXPOSURES` gives the unit
 *   (`unit=level` pairs, space-separated), else `SHIM_EXPOSURE` (1.9) for nothomealone.service and
 *   1.0 for the others.
 * - `pkcheck --version` succeeds, as polkit is installed, unless `SHIM_POLKIT` is `missing`.
 * - `git --version` succeeds, as git is installed, unless `SHIM_GIT` is `missing`.
 * - `systemd-run` runs its command, after the options, as the shim's own user; an absolute command
 *   is looked up under NOTHOMEALONE_ROOT first.
 * - `curl … -o <file> <url>` copies `SHIM_DOWNLOADS/<url's path>`, or exits 22 when it isn't there;
 *   the URL's query is left out of the path. `curl -w '%{redirect_url}' <url>` answers where the URL
 *   redirects to, read from `SHIM_DOWNLOADS/<url's path>.redirect`, or exits 22 when there is none.
 * - The release's stub `node`: `-e <script>` (the health poll) exits `SHIM_HEALTH_EXIT` (0);
 *   `dist/cli.js setup-link` prints a set-up link; `dist/cli.js backup …` prints a snapshot's
 *   folder; anything else succeeds silently.
 */
const defaultAnswers: Readonly<Record<ShimmedCommand, string>> = {
  id: `[[ "\${1:-}" == -u ]] && { echo "\${SHIM_UID:-0}"; exit 0; }; [[ "\${1:-}" == -un ]] && { [[ "\${SHIM_UID:-0}" == 0 ]] && echo root || echo someone; exit 0; }; exit 0`,
  uname: `[[ "\${1:-}" == -m ]] && echo "\${SHIM_MACHINE:-x86_64}" || echo Linux; exit 0`,
  dpkg: `[[ "\${1:-}" == --print-architecture ]] && { echo "\${SHIM_DPKG_ARCH:-amd64}"; exit 0; }; exit 0`,
  systemctl: `
case "\${1:-}" in
  --version) echo "systemd \${SHIM_SYSTEMD_VERSION:-256} (\${SHIM_SYSTEMD_VERSION:-256}.5-2)"; echo "+PAM +AUDIT"; exit 0 ;;
  is-active)
    shift; while [[ "\${1:-}" == -* ]]; do shift; done
    for unit in \${SHIM_ACTIVE_UNITS:-}; do [[ "$unit" == "$1" || "$unit" == "$1.service" ]] && { echo active; exit 0; }; done
    echo inactive; exit 3 ;;
  list-units)
    shift; patterns=(); while [[ $# -gt 0 ]]; do [[ "$1" != -* ]] && patterns+=("$1"); shift; done
    for unit in \${SHIM_ACTIVE_UNITS:-}; do
      for pattern in "\${patterns[@]}"; do
        # shellcheck disable=SC2053
        [[ "$unit" == $pattern ]] && { echo "$unit loaded active running"; break; }
      done
    done
    exit 0 ;;
esac
exit 0`,
  "systemd-sysusers": "exit 0",
  "systemd-run": `
while [[ $# -gt 0 ]]; do
  case "$1" in
    -p|--property|--uid|--gid|--setenv|--working-directory|-E) shift 2 ;;
    --) shift; break ;;
    -*) shift ;;
    *) break ;;
  esac
done
command="$1"; shift
[[ "$command" == /* && -e "\${NOTHOMEALONE_ROOT:-}$command" ]] && command="\${NOTHOMEALONE_ROOT:-}$command"
exec "$command" "$@"`,
  "systemd-analyze": `
[[ "\${1:-}" == security ]] || exit 0
unit="\${!#}"; unit="\${unit##*/}"
level=1.0; [[ "$unit" == nothomealone.service ]] && level="\${SHIM_EXPOSURE:-1.9}"
for pair in \${SHIM_EXPOSURES:-}; do [[ "\${pair%%=*}" == "$unit" ]] && level="\${pair#*=}"; done
echo "→ Overall exposure level for $unit: $level OK :-)"
exit 0`,
  pkcheck: `[[ "\${SHIM_POLKIT:-installed}" == missing ]] && { echo "pkcheck: command not found" >&2; exit 127; }; exit 0`,
  git: `[[ "\${SHIM_GIT:-installed}" == missing ]] && { echo "git: command not found" >&2; exit 127; }; exit 0`,
  getconf: `
[[ "\${1:-}" == GNU_LIBC_VERSION ]] || exit 0
[[ "\${SHIM_LIBC:-glibc}" == musl ]] && { echo "getconf: Unrecognized variable 'GNU_LIBC_VERSION'" >&2; exit 1; }
echo "glibc 2.41"; exit 0`,
  df: `
path="\${!#}"
echo "Filesystem 1024-blocks Used Available Capacity Mounted on"
echo "/dev/fake 200000000 1000 \${SHIM_DF_AVAILABLE_KB:-100000000} 1% $path"
exit 0`,
  chown: `
recursive=-
args=()
for argument in "$@"; do
  case "$argument" in -R) recursive=R ;; -h|-f|--) ;; *) args+=("$argument") ;; esac
done
owner="\${args[0]}"
for path in "\${args[@]:1}"; do
  [[ -e "$path" || -L "$path" ]] || { echo "chown: cannot access '$path'" >&2; exit 1; }
  echo "$recursive $owner $(realpath -s "$path")" >> "$SHIM_STATE/owners"
done
exit 0`,
  stat: `
format=""; follow=(); paths=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    -c|--format) format="$2"; shift 2 ;;
    --format=*|--printf=*) format="\${1#*=}"; shift ;;
    -L) follow=(-L); shift ;;
    -*) shift ;;
    *) paths+=("$1"); shift ;;
  esac
done
[[ -n "$format" ]] || exec "$SHIM_REAL_STAT" "\${follow[@]}" "\${paths[@]}"
# The installer's audit asks about every file of a release, so nothing here starts a process per path.
ledger=()
[[ -f "$SHIM_STATE/owners" ]] && mapfile -t ledger < "$SHIM_STATE/owners"
IFS=';' read -ra pairs <<< "\${SHIM_DEVICES:-}"
mapfile -t -d '' real_paths < <(realpath -szm -- "\${paths[@]}")
find_owner() {
  local entry recursive entry_owner entry_path owner=root:root
  for entry in "\${ledger[@]}"; do
    read -r recursive entry_owner entry_path <<< "$entry"
    if [[ "$1" == "$entry_path" || ( "$recursive" == R && "$1" == "$entry_path"/* ) ]]; then owner="$entry_owner"; fi
  done
  user="\${owner%%:*}"; group="$user"
  [[ "$owner" == *:?* ]] && group="\${owner#*:}"
}
find_device() {
  local best="" pair prefix
  device=2049
  for pair in "\${pairs[@]}"; do
    prefix="\${pair%%=*}"
    if [[ ( "$1" == "$prefix" || "$1" == "$prefix"/* ) && \${#prefix} -gt \${#best} ]]; then best="$prefix"; device="\${pair#*=}"; fi
  done
}
status=0
batch=(); batch_answer=""
print_batch() {
  [[ \${#batch[@]} -eq 0 ]] && return
  "$SHIM_REAL_STAT" "\${follow[@]}" -c "$batch_answer" -- "\${batch[@]}" || status=1
  batch=()
}
for index in "\${!paths[@]}"; do
  path="\${paths[index]}"
  [[ -e "$path" || -L "$path" ]] || { print_batch; echo "stat: cannot statx '$path': No such file or directory" >&2; status=1; continue; }
  find_owner "\${real_paths[index]}"; find_device "\${real_paths[index]}"
  user_id=990; [[ "$user" == root ]] && user_id=0
  group_id=990; [[ "$group" == root ]] && group_id=0
  answer="$format"
  answer="\${answer//%U/$user}"; answer="\${answer//%G/$group}"
  answer="\${answer//%u/$user_id}"; answer="\${answer//%g/$group_id}"
  answer="\${answer//%d/$device}"
  [[ "$answer" == "$batch_answer" ]] || print_batch
  batch_answer="$answer"; batch+=("$path")
done
print_batch
exit "$status"`,
  userdel: "exit 0",
  groupdel: "exit 0",
  "apt-get": "exit 0",
  dnf: "exit 0",
  caddy: "exit 0",
  curl: `
output=""; url=""; write_out=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -o|--output) output="$2"; shift 2 ;;
    -w|--write-out) write_out="$2"; shift 2 ;;
    --proto|--max-filesize|--max-time|--retry|-H|--header) shift 2 ;;
    https://*) url="$1"; shift ;;
    *) shift ;;
  esac
done
path="\${url#https://*/}"
source_file="\${SHIM_DOWNLOADS:-/nonexistent}/\${path%%[?]*}"
if [[ "$write_out" == "%{redirect_url}" ]]; then
  [[ -f "$source_file.redirect" ]] || { echo "curl: (22) The requested URL returned error: 404" >&2; exit 22; }
  printf '%s' "$(cat "$source_file.redirect")"; exit 0
fi
[[ -f "$source_file" ]] || { echo "curl: (22) The requested URL returned error: 404" >&2; exit 22; }
if [[ -n "$output" ]]; then cp "$source_file" "$output"; else cat "$source_file"; fi
exit 0`,
  // "$1" is the stub's own path, so its arguments start at "$2".
  node: `
case "\${2:-}" in
  -e|--eval) exit "\${SHIM_HEALTH_EXIT:-0}" ;;
esac
arguments=" $* "
case "$arguments" in
  *" dist/cli.js setup-link "*) echo "https://home.example.org/setup#first-admin-token" ;;
  *" dist/cli.js backup "*) echo "/var/lib/nothomealone/backups/pre-update-20261213T101500000Z" ;;
esac
exit 0`,
};

// Every shim sources it, as `source dispatch <name> "$@"`.
const DISPATCHER = `# Logs the call, then answers from the test's own answer, else the harness's default.
set -uo pipefail
name="$1"; shift
{ printf '%s' "$name"; printf ' %s' "$@"; printf '\\n'; } >> "$SHIM_LOG"
[[ -f "$SHIM_ANSWERS/$name" ]] && source "$SHIM_ANSWERS/$name"
source "$SHIM_DEFAULTS/$name"
`;

/** A real command's path, found on the test's own PATH, for a shim that wraps it. */
function realCommand(name: string): string {
  for (const folder of (process.env["PATH"] ?? "/usr/bin:/bin").split(":")) {
    if (folder !== "" && existsSync(join(folder, name))) return join(folder, name);
  }
  throw new Error(`${name} isn't on PATH`);
}

/** A shim's script. It names bash itself and sources the dispatcher, as an install calls dozens. */
function shimScript(shims: string, call: string): string {
  return `#!${realCommand("bash")}\nsource "${join(shims, "dispatch")}" ${call} "$@"\n`;
}

export interface Sandbox {
  /** The fake root, NOTHOMEALONE_ROOT. */
  readonly root: string;
  /** Where releases, downloads and the shims' state live, outside the fake root. */
  readonly work: string;
  readonly shims: string;
  /** Removes the sandbox. */
  readonly remove: () => void;
}

export interface SandboxOptions {
  /** `/etc/os-release`'s text; Debian 13 when left out, none when null. */
  readonly osRelease?: string | null;
}

export const debian13 = 'PRETTY_NAME="Debian GNU/Linux 13 (trixie)"\nID=debian\nVERSION_ID="13"\n';

/** A fresh fake root with `/etc/os-release`, and the shims on a PATH of their own. */
export function newSandbox(options: SandboxOptions = {}): Sandbox {
  const work = mkdtempSync(join(tmpdir(), "nothomealone-install-"));
  const root = join(work, "root");
  const shims = join(work, "shims");
  for (const folder of [
    root,
    shims,
    join(shims, "bin"),
    join(shims, "defaults"),
    join(shims, "answers"),
    join(shims, "state"),
  ]) {
    mkdirSync(folder, { recursive: true });
  }
  writeFileSync(join(shims, "dispatch"), DISPATCHER);
  for (const [name, snippet] of Object.entries(defaultAnswers)) {
    writeFileSync(join(shims, "defaults", name), `${snippet}\n`);
  }
  for (const name of shimmedCommands) {
    writeFileSync(join(shims, "bin", name), shimScript(shims, name), { mode: 0o755 });
  }
  writeFileSync(join(shims, "log"), "");
  if (options.osRelease !== null) {
    mkdirSync(join(root, "etc"), { recursive: true });
    writeFileSync(join(root, "etc/os-release"), options.osRelease ?? debian13);
  }
  return { root, work, shims, remove: () => rmSync(work, { recursive: true, force: true }) };
}

/** Makes a shim answer with a bash snippet of the test's own, run before its default. */
export function answer(sandbox: Sandbox, command: ShimmedCommand, snippet: string): void {
  writeFileSync(join(sandbox.shims, "answers", command), `${snippet}\n`);
}

/** Every shim call so far, one `<name> <argv…>` line each, oldest first. */
export function shimLog(sandbox: Sandbox): string[] {
  return readFileSync(join(sandbox.shims, "log"), "utf8")
    .split("\n")
    .filter((line) => line !== "");
}

/** Clears the shim log, such as between an install and the upgrade a test checks. */
export function clearShimLog(sandbox: Sandbox): void {
  writeFileSync(join(sandbox.shims, "log"), "");
}

/** Writes a release's stub `node`, which logs and answers through the shims, making its folder. */
export function writeStubNode(sandbox: Sandbox, path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, shimScript(sandbox.shims, 'node "$0"'), { mode: 0o755 });
}

export interface FakeReleaseOptions {
  readonly version: string;
  readonly architecture?: "x64" | "arm64";
  /** Extra files, by path in the release, such as a unit only this release ships. */
  readonly extraFiles?: Readonly<Record<string, string>>;
  /** Paths in the release left out, such as a unit a newer release no longer ships. */
  readonly omit?: readonly string[];
}

/** The deploy files a release ships, as `scripts/release/stage.ts` copies them. */
function deployFilesOf(folder: string, prefix = ""): string[] {
  return readdirSync(join(folder, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) return deployFilesOf(folder, path);
    return entry.name === "README.md" && prefix === "" ? [] : [path];
  });
}

/**
 * A release's top folder, `nothomealone-<v>-linux-<arch>/`, as the tarball unpacks: the real
 * `deploy/` files and installer, and stand-ins for the server and Node. Its `node/bin/node` is a
 * stub that logs and answers through the shims.
 */
export function makeRelease(sandbox: Sandbox, options: FakeReleaseOptions): string {
  const architecture = options.architecture ?? "x64";
  const release = join(
    sandbox.work,
    "releases",
    `nothomealone-${options.version}-linux-${architecture}`,
  );
  const files: Record<string, string | Buffer> = {
    VERSION: `${options.version}\n`,
    ARCH: `${architecture}\n`,
    "server/package.json": '{ "name": "@nothomealone/server" }\n',
    "server/dist/main.js": "// stand-in\n",
    "server/dist/cli.js": "// stand-in\n",
    "node/LICENSE": "stand-in\n",
    "release-signing-keys/keys.json": '{ "keys": [] }\n',
    "helper/package.json": '{ "type": "module" }\n',
    "helper/main.js": "// stand-in\n",
    "helper/release/check.js": "// stand-in\n",
  };
  for (const path of deployFilesOf(deployFolder)) {
    if (path.startsWith("installer/")) continue;
    // As bytes: the apt keyring is binary.
    files[`deploy/${path}`] = readFileSync(join(deployFolder, path));
  }
  Object.assign(files, options.extraFiles);
  for (const path of options.omit ?? []) delete files[path];
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(release, path)), { recursive: true });
    writeFileSync(join(release, path), text, { mode: 0o644 });
  }
  if (!(options.omit ?? []).includes("installer/install.sh")) {
    mkdirSync(join(release, "installer"), { recursive: true });
    copyFileSync(installerScript, join(release, "installer/install.sh"));
    chmodSync(join(release, "installer/install.sh"), 0o755);
  }
  if (existsSync(join(release, "deploy/bin/nothomealone"))) {
    chmodSync(join(release, "deploy/bin/nothomealone"), 0o755);
  }
  writeStubNode(sandbox, join(release, "node/bin/node"));
  return release;
}

export interface ScriptRun {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

export interface RunOptions {
  /** The lines the admin types on the terminal; no terminal at all when null. */
  readonly tty?: readonly string[] | null;
  /** More environment, such as a shim's `SHIM_*` answer. */
  readonly env?: Readonly<Record<string, string>>;
  /** What the script reads on stdin. */
  readonly input?: string;
}

/** Runs a script with bash in the sandbox: NOTHOMEALONE_ROOT, NOTHOMEALONE_TTY and the shims. */
export function runScript(
  sandbox: Sandbox,
  script: string,
  args: readonly string[],
  options: RunOptions = {},
): ScriptRun {
  const tty = join(sandbox.work, "tty");
  rmSync(tty, { force: true });
  if (options.tty !== null)
    writeFileSync(tty, (options.tty ?? []).map((line) => `${line}\n`).join(""));
  const result = spawnSync("bash", [script, ...args], {
    encoding: "utf8",
    input: options.input ?? "",
    env: {
      PATH: `${join(sandbox.shims, "bin")}:${process.env["PATH"] ?? "/usr/bin:/bin"}`,
      HOME: sandbox.work,
      LANG: "C.UTF-8",
      NOTHOMEALONE_ROOT: sandbox.root,
      NOTHOMEALONE_TTY: tty,
      SHIM_LOG: join(sandbox.shims, "log"),
      SHIM_ANSWERS: join(sandbox.shims, "answers"),
      SHIM_DEFAULTS: join(sandbox.shims, "defaults"),
      SHIM_STATE: join(sandbox.shims, "state"),
      SHIM_REAL_STAT: realCommand("stat"),
      ...options.env,
    },
  });
  if (result.error !== undefined) throw result.error;
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** Every path under the fake root, relative to it, sorted; empty for a root nothing changed. */
export function listTree(root: string, prefix = ""): string[] {
  if (!existsSync(join(root, prefix))) return [];
  return readdirSync(join(root, prefix), { withFileTypes: true })
    .flatMap((entry) => {
      const path = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      return entry.isDirectory() && !entry.isSymbolicLink()
        ? [path, ...listTree(root, path)]
        : [path];
    })
    .toSorted();
}

/** The owner the chown shim gave a path, `user:group`, root's by default. */
export function ownerOf(sandbox: Sandbox, path: string): string {
  const ledger = join(sandbox.shims, "state/owners");
  const absolute = join(sandbox.root, path);
  let owner = "root:root";
  if (!existsSync(ledger)) return owner;
  for (const line of readFileSync(ledger, "utf8").split("\n")) {
    const [recursive, entryOwner = "", entryPath = ""] = line.split(" ");
    if (absolute === entryPath || (recursive === "R" && absolute.startsWith(`${entryPath}/`))) {
      owner = entryOwner.includes(":") ? entryOwner : `${entryOwner}:${entryOwner}`;
      if (owner.endsWith(":")) owner = `${owner}${owner.slice(0, -1)}`;
    }
  }
  return owner;
}
