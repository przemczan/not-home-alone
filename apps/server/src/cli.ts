import { pino } from "pino";
import { runCheckMigrationsCommand } from "./check-migrations-command.ts";
import { ConfigError, loadConfig } from "./platform/config.ts";
import { DataInUseError } from "./platform/instance-lock.ts";
import { configuredDataPaths } from "./platform/paths.ts";
import { assertNoInterruptedRestore, InterruptedRestoreError } from "./platform/restore-marker.ts";
import { SecretKeyError } from "./platform/secret-key.ts";
import { FilesFolderStateError } from "./platform/storage/files-folder-state.ts";
import { defaultMigrationsFolder } from "./main.ts";
import { openServerCommands } from "./open-server-commands.ts";
import { processRestoreOptions, runRestoreCommand } from "./restore-command.ts";
import { commandOf, runCommand, USAGE } from "./server-command-line.ts";

/**
 * The server's commands (docs/installation/decisions/0011-admin-commands.md), on the same database
 * as the running server; `server-command-line.ts` lists them and what each prints. `setup-link` and
 * `reset-admin` write an audit entry by "server command" (accounts decision 0024). `restore` is
 * dispatched before anything in the data folder is touched (`restore-command.ts`), and so is
 * `check-migrations`, which runs under the running service and only reads its database
 * (`check-migrations-command.ts`).
 */
async function run(args: readonly string[]): Promise<number> {
  if (args[0] === "restore") return runRestoreCommand(args.slice(1), processRestoreOptions());
  if (args[0] === "check-migrations") {
    return runCheckMigrationsCommand(args.slice(1), {
      environment: process.env,
      printError: (text) => process.stderr.write(`${text}\n`),
    });
  }
  const command = commandOf(args);
  if (command === undefined) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const config = loadConfig(process.env);
  // Log lines go to stderr, so stdout holds the command's answer alone.
  const logger = pino(
    { level: config.logLevel === "info" ? "warn" : config.logLevel },
    process.stderr,
  );
  const paths = configuredDataPaths(config.dataDir);
  assertNoInterruptedRestore(paths);
  const { commands, close } = openServerCommands({
    config,
    paths,
    environment: process.env,
    migrationsFolder: defaultMigrationsFolder,
    logger,
  });
  try {
    // Steps go to stderr as they happen, as the log does, so stdout holds the answer alone.
    const outcome = await runCommand(command, commands, {
      progress: (line) => process.stderr.write(`${line}\n`),
    });
    if (outcome.exitCode === 0) process.stdout.write(`${outcome.stdout}\n`);
    else process.stderr.write(`${outcome.stderr}\n`);
    return outcome.exitCode;
  } finally {
    await close();
  }
}

function isKnownFailure(error: unknown): error is Error {
  return (
    error instanceof ConfigError ||
    error instanceof SecretKeyError ||
    error instanceof InterruptedRestoreError ||
    error instanceof DataInUseError ||
    error instanceof FilesFolderStateError
  );
}

try {
  process.exitCode = await run(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`${isKnownFailure(error) ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
