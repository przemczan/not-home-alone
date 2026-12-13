import { pino } from "pino";
import { AdminAlreadyExists, createAccountsModule } from "./modules/accounts/index.ts";
import { AuditLog } from "./platform/audit/audit-log.ts";
import { systemClock } from "./platform/clock.ts";
import { SecuritySettings } from "./platform/security/security-settings.ts";
import { ConfigError, instanceOrigin, loadConfig } from "./platform/config.ts";
import { prepareDatabase } from "./platform/database/migrate.ts";
import { ensureInstanceFamily } from "./platform/family.ts";
import { SessionEndedHook } from "./platform/http/caller.ts";
import { dataPaths, ensureDataFolders } from "./platform/paths.ts";
import { LocalDiskFileStorage } from "./platform/storage/local-disk-file-storage.ts";
import { defaultMigrationsFolder } from "./main.ts";

const USAGE = "Usage: cli.js setup-link";

/**
 * The server's commands (docs/installation/decisions/0011-admin-commands.md), on the same database
 * as the running server. `setup-link` prints the first admin's one-time set-up link while no admin
 * exists. `reset-admin` comes with the second factor, in part 4.
 */
function run(args: readonly string[]): number {
  if (args[0] !== "setup-link" || args.length !== 1) {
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
  const database = prepareDatabase(paths, { migrationsFolder: defaultMigrationsFolder, logger });
  try {
    const familyId = ensureInstanceFamily(database.db);
    // The command's own set-up link entry comes with reset-admin (0024).
    const accounts = createAccountsModule({
      database,
      clock: systemClock,
      origin: instanceOrigin(config),
      sessionEnded: new SessionEndedHook(),
      audit: new AuditLog({ db: database.db, familyId, clock: systemClock }),
      securitySettings: new SecuritySettings({ db: database.db, familyId, clock: systemClock }),
      // The command stores no file; the port is there for the module's avatars.
      files: new LocalDiskFileStorage({ database, paths, logger }),
    });
    const link = accounts.issueFirstAdminSetupLink.execute(familyId);
    process.stdout.write(`${link.url}\n`);
    return 0;
  } catch (error) {
    if (!(error instanceof AdminAlreadyExists)) throw error;
    process.stderr.write(`${error.message}\n`);
    return 1;
  } finally {
    database.sqlite.close();
  }
}

try {
  process.exitCode = run(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`${error instanceof ConfigError ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
