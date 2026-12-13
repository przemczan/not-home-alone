import { pino } from "pino";
import { systemClock } from "./platform/clock.ts";
import { ConfigError, instanceOrigin, loadConfig } from "./platform/config.ts";
import { prepareDatabase } from "./platform/database/migrate.ts";
import { ensureInstanceFamily } from "./platform/family.ts";
import { dataPaths, ensureDataFolders } from "./platform/paths.ts";
import { readRelease } from "./platform/release.ts";
import { loadSecretKey, SecretKeyError } from "./platform/secret-key.ts";
import { LocalDiskFileStorage } from "./platform/storage/local-disk-file-storage.ts";
import { defaultMigrationsFolder, defaultReleaseFiles } from "./main.ts";
import { commandOf, runCommand, USAGE } from "./server-command-line.ts";
import { createServerCommands } from "./server-commands.ts";

/**
 * The server's commands (docs/installation/decisions/0011-admin-commands.md), on the same database
 * as the running server; `server-command-line.ts` lists them and what each prints. `setup-link` and
 * `reset-admin` write an audit entry by "server command" (accounts decision 0024).
 */
async function run(args: readonly string[]): Promise<number> {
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
  const paths = dataPaths(config.dataDir);
  ensureDataFolders(paths);
  const secretKey = loadSecretKey({ environment: process.env, dataDir: config.dataDir });
  const database = prepareDatabase(paths, { migrationsFolder: defaultMigrationsFolder, logger });
  const files = new LocalDiskFileStorage({ database, paths, logger });
  try {
    const commands = createServerCommands({
      database,
      familyId: ensureInstanceFamily(database.db),
      clock: systemClock,
      origin: instanceOrigin(config),
      files,
      dataFolder: config.dataDir,
      paths,
      release: readRelease(defaultReleaseFiles),
      secretKey,
      defaultLanguage: config.defaultLanguage,
      logger,
    });
    const outcome = await runCommand(command, commands);
    if (outcome.exitCode === 0) process.stdout.write(`${outcome.stdout}\n`);
    else process.stderr.write(`${outcome.stderr}\n`);
    return outcome.exitCode;
  } finally {
    // Waits for the unlinks a backup let go of, before the database closes.
    await files.close();
    database.sqlite.close();
  }
}

try {
  process.exitCode = await run(process.argv.slice(2));
} catch (error) {
  const known = error instanceof ConfigError || error instanceof SecretKeyError;
  process.stderr.write(`${known ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
