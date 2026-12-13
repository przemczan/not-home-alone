import {
  createAccountsModule,
  type IssuedSetupLink,
  type MemberDataRemover,
  type ModulePermissionsPort,
  type PasswordHasher,
} from "./modules/accounts/index.ts";
import { AuditLog } from "./platform/audit/audit-log.ts";
import type { Clock } from "./platform/clock.ts";
import type { Database } from "./platform/database/open.ts";
import { FamilySettings } from "./platform/family-settings.ts";
import { SessionEndedHook } from "./platform/http/caller.ts";
import { SecuritySettings } from "./platform/security/security-settings.ts";
import type { FileStorage } from "./platform/storage/file-storage.ts";

/**
 * The commands manage no member's permissions; those belong to the running server, which keeps them
 * in memory and tells members' screens of each change.
 */
const noModulePermissions: ModulePermissionsPort = {
  listFor: () => {
    throw new Error("Server commands don't read members' module permissions");
  },
  setFor: () => {
    throw new Error("Server commands don't change members' module permissions");
  },
};

const noMemberDataRemover: MemberDataRemover = {
  remove: () => {
    throw new Error("Server commands don't remove members");
  },
};

/** A server command comes from no address and no browser. */
const SERVER_COMMAND_ORIGIN = { ip: null, userAgent: null } as const;

export interface ServerCommandsDependencies {
  readonly database: Database;
  readonly familyId: string;
  readonly clock: Clock;
  /** Where members reach the instance, which set-up links point to. */
  readonly origin: string;
  /** The command stores no file; the port is there for the module's avatars. */
  readonly files: FileStorage;
  readonly passwordHasher?: PasswordHasher;
  /** The instance's secret key, loaded as the running server loads it. */
  readonly secretKey: Uint8Array;
}

/**
 * The server's commands (docs/installation/decisions/0011-admin-commands.md), run as their own
 * process on the running server's database; each writes its audit entry by "server command"
 * (docs/accounts-and-access/decisions/0024-server-commands-in-audit-log.md).
 */
export interface ServerCommands {
  /** The first admin's one-time set-up link, while no admin exists. */
  setupLink(): IssuedSetupLink;
  /** A locked-out admin's one-time, 1-hour link to set a new password. */
  resetAdmin(username: string): IssuedSetupLink;
}

export function createServerCommands(dependencies: ServerCommandsDependencies): ServerCommands {
  const { database, familyId, clock } = dependencies;
  const accounts = createAccountsModule({
    database,
    clock,
    origin: dependencies.origin,
    // Sockets of the running server are another process's: they close at their next session check.
    sessionEnded: new SessionEndedHook(),
    audit: new AuditLog({ db: database.db, familyId, clock }),
    securitySettings: new SecuritySettings({ db: database.db, familyId, clock }),
    familyProfile: new FamilySettings({ db: database.db, familyId }),
    files: dependencies.files,
    modulePermissions: noModulePermissions,
    memberData: noMemberDataRemover,
    secretKey: dependencies.secretKey,
    ...(dependencies.passwordHasher === undefined
      ? {}
      : { passwordHasher: dependencies.passwordHasher }),
  });
  return {
    setupLink: () => accounts.issueFirstAdminSetupLink.execute(familyId, SERVER_COMMAND_ORIGIN),
    resetAdmin: (username) =>
      accounts.resetAdmin.execute(familyId, username, SERVER_COMMAND_ORIGIN),
  };
}
