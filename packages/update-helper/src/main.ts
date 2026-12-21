// The update helper's entry point, /usr/lib/nothomealone/helper/main.js: `verify` and `apply` for
// their units, `recover` for `nothomealone update-recover` and `check-installer <folder>` for
// `nothomealone update`. In git mode (docs/installation/git-mode.md), `git-check`, `build` and
// `switch` for their units, run as the build user, which take no argument: the repository comes
// from config.env alone, and the branch from the build user's own selected-branch.
//
// Every module is imported statically, so all of them are loaded before apply runs the installer,
// which replaces this folder under the running process.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { apply } from "./apply.ts";
import { serviceHealthCheck } from "./health.ts";
import { checkInstaller } from "./installer-check.ts";
import { build, systemBuildRunner, systemDownload } from "./git/build.ts";
import { gitCheck, systemGit } from "./git/check.ts";
import { branchSwitch } from "./git/switch.ts";
import { BUILD_USER, helperPaths, SERVICE_USER } from "./paths.ts";
import { ownerFromPasswd } from "./pinned-file.ts";
import { recover } from "./recover.ts";
import { systemRunner } from "./runner.ts";
import { systemFreeBytes, verify } from "./verify.ts";

export type HelperCommand = () => Promise<number>;

export interface HelperCommands {
  readonly verify: HelperCommand;
  readonly apply: HelperCommand;
  readonly recover: HelperCommand;
  readonly checkInstaller: (folder: string) => Promise<number>;
  readonly gitCheck: HelperCommand;
  readonly build: HelperCommand;
  readonly switch: HelperCommand;
}

export const USAGE =
  "Usage: main.js verify | apply | recover | check-installer <folder> | git-check | build | switch";

const now = () => new Date();

/** The unit's journal keeps stdout. */
const log = (line: string) => {
  process.stdout.write(`${line}\n`);
};

/** What the helper runs on a server. */
export function systemCommands(): HelperCommands {
  const paths = helperPaths();
  const runner = systemRunner;
  // The git-mode units get config.env's values in their environment, as they can't read the file.
  const gitModeDependencies = {
    paths,
    env: (key: string) => process.env[key],
    now,
    git: systemGit,
    log,
  };
  const applyDependencies = {
    paths,
    now,
    runner,
    healthCheck: serviceHealthCheck({ paths, runner }),
    log,
  };
  return {
    verify: () =>
      verify({
        paths,
        now,
        serviceUser: () => ownerFromPasswd(paths.passwdFile, SERVICE_USER),
        buildUser: () => ownerFromPasswd(paths.passwdFile, BUILD_USER),
        freeBytes: systemFreeBytes,
        log,
      }),
    apply: () => apply(applyDependencies),
    recover: () => recover(applyDependencies),
    checkInstaller: (folder) =>
      checkInstaller(folder, {
        paths,
        print: log,
        printError: (line) => process.stderr.write(`${line}\n`),
      }),
    gitCheck: () => gitCheck(gitModeDependencies),
    build: () =>
      build({ ...gitModeDependencies, run: systemBuildRunner, download: systemDownload }),
    switch: () =>
      branchSwitch({
        ...gitModeDependencies,
        serviceUser: () => ownerFromPasswd(paths.passwdFile, SERVICE_USER),
      }),
  };
}

/** The command `args` names, bound to its arguments; undefined for wrong arguments. */
function commandOf(args: readonly string[], commands: HelperCommands): HelperCommand | undefined {
  const [name, ...rest] = args;
  switch (name) {
    case "verify":
    case "apply":
    case "recover":
    case "build":
    case "switch":
      return rest.length === 0 ? commands[name] : undefined;
    case "git-check":
      return rest.length === 0 ? commands.gitCheck : undefined;
    case "check-installer": {
      const [folder] = rest;
      return rest.length === 1 && folder !== undefined && folder !== ""
        ? () => commands.checkInstaller(folder)
        : undefined;
    }
    default:
      return undefined;
  }
}

/** Runs the command `args` names; answers the exit code, 2 for wrong arguments. */
export async function main(
  args: readonly string[],
  commands: HelperCommands,
  printError: (line: string) => void,
): Promise<number> {
  const command = commandOf(args, commands);
  if (command === undefined) {
    printError(USAGE);
    return 2;
  }
  try {
    return await command();
  } catch (error) {
    printError(
      `${args[0] ?? ""} failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
    );
    return 1;
  }
}

function runAsProgram(): boolean {
  const script = process.argv[1];
  return script !== undefined && realpathSync(script) === fileURLToPath(import.meta.url);
}

if (runAsProgram()) {
  process.exitCode = await main(process.argv.slice(2), systemCommands(), (line) =>
    process.stderr.write(`${line}\n`),
  );
}
