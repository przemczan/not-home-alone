import { pino } from "pino";
import { AdminAlreadyExists, NotAnAdmin, type IssuedSetupLink } from "./modules/accounts/index.ts";
import { systemClock } from "./platform/clock.ts";
import { ConfigError, instanceOrigin, loadConfig } from "./platform/config.ts";
import { prepareDatabase } from "./platform/database/migrate.ts";
import { ensureInstanceFamily } from "./platform/family.ts";
import { dataPaths, ensureDataFolders } from "./platform/paths.ts";
import { loadSecretKey, SecretKeyError } from "./platform/secret-key.ts";
import { LocalDiskFileStorage } from "./platform/storage/local-disk-file-storage.ts";
import { defaultMigrationsFolder } from "./main.ts";
import { createServerCommands, type ServerCommands } from "./server-commands.ts";

const USAGE = "Usage: cli.js setup-link | cli.js reset-admin <username>";

type Command = (commands: ServerCommands) => IssuedSetupLink | Promise<IssuedSetupLink>;

/** Which command to run, read from the arguments; undefined for arguments no command takes. */
function commandOf(args: readonly string[]): Command | undefined {
  const [name, username, ...rest] = args;
  if (name === "setup-link" && username === undefined) return (commands) => commands.setupLink();
  if (name === "reset-admin" && username !== undefined && rest.length === 0) {
    return (commands) => commands.resetAdmin(username);
  }
  return undefined;
}

/**
 * The server's commands (docs/installation/decisions/0011-admin-commands.md), on the same database
 * as the running server. `setup-link` prints the first admin's one-time set-up link while no admin
 * exists; `reset-admin <username>` prints a locked-out admin's one-time, 1-hour link to set a new
 * password and alerts every other enabled admin. Both write an audit entry by "server command"
 * (accounts decision 0024).
 */
async function run(args: readonly string[]): Promise<number> {
  const command = commandOf(args);
  if (command === undefined) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const config = loadConfig(process.env);
  // Log lines go to stderr, so stdout holds the link alone.
  const logger = pino(
    { level: config.logLevel === "info" ? "warn" : config.logLevel },
    process.stderr,
  );
  const paths = dataPaths(config.dataDir);
  ensureDataFolders(paths);
  const secretKey = loadSecretKey({ environment: process.env, dataDir: config.dataDir });
  const database = prepareDatabase(paths, { migrationsFolder: defaultMigrationsFolder, logger });
  try {
    const commands = createServerCommands({
      database,
      familyId: ensureInstanceFamily(database.db),
      clock: systemClock,
      origin: instanceOrigin(config),
      files: new LocalDiskFileStorage({ database, paths, logger }),
      secretKey,
      defaultLanguage: config.defaultLanguage,
      logger,
    });
    const link = await command(commands);
    process.stdout.write(`${link.url}\n`);
    return 0;
  } catch (error) {
    if (!(error instanceof AdminAlreadyExists || error instanceof NotAnAdmin)) throw error;
    process.stderr.write(`${error.message}\n`);
    return 1;
  } finally {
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
