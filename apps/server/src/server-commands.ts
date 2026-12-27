import type { FilesFolder, InstallMethod } from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import { accountRecipients } from "./account-recipients.ts";
import { deliveredAdminResetAlert } from "./admin-reset-alert.ts";
import {
  createAccountsModule,
  type IssuedSetupLink,
  type MemberDataRemover,
  type MemberProfilesChanged,
  type MemberTimeZonesChanged,
  type ModulePermissionsPort,
  type PasswordHasher,
  SharpAvatarProcessor,
} from "./modules/accounts/index.ts";
import {
  internetMapSources,
  wireMapFile,
  type InstalledMapFile,
  type MapArea,
  type MapSize,
  type MapSources,
} from "./modules/location/index.ts";
import { AuditLog } from "./platform/audit/audit-log.ts";
import { BackupService, type BackupTarget, type Snapshot } from "./platform/backups/index.ts";
import {
  restoreBackup,
  type RestoreDependencies,
  type RestoreResult,
} from "./platform/backups/restore.ts";
import type { Clock } from "./platform/clock.ts";
import type { Database } from "./platform/database/open.ts";
import { createEmailPlatform, type MailSender } from "./platform/email/index.ts";
import { FamilySettings } from "./platform/family-settings.ts";
import { SessionEndedHook } from "./platform/http/caller.ts";
import type { ModuleAccess } from "./platform/live-updates/audience-filter.ts";
import type { Logger } from "./platform/logger.ts";
import { mediaLimit, SharpImages } from "./platform/media/index.ts";
import { ModuleRegistry } from "./platform/modules/index.ts";
import type { DataPaths } from "./platform/paths.ts";
import {
  createNotificationChannels,
  createNotificationsPlatform,
  createWebPushPlatform,
  type PushSender,
} from "./platform/notifications/index.ts";
import { SecuritySettings } from "./platform/security/security-settings.ts";
import { FileSettings } from "./platform/storage/file-settings.ts";
import type { FileStorage } from "./platform/storage/file-storage.ts";
import { FilesFolders } from "./platform/storage/files-folder.ts";
import { StatfsFreeSpace, type FreeSpace } from "./platform/storage/free-space.ts";
import { FreeSpaceWatch } from "./platform/storage/free-space-watch.ts";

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

const noMemberTimeZones: MemberTimeZonesChanged = {
  changed: () => {
    throw new Error("Server commands don't change time zones");
  },
};

const noMemberProfiles: MemberProfilesChanged = {
  changed: () => {
    throw new Error("Server commands don't add members or change profiles");
  },
};

/**
 * The commands send the platform's admin alerts alone, which skip the module gate; a module's
 * notification would be a bug here, so every module reads as off.
 */
const noModuleAccess: ModuleAccess = {
  isOn: () => false,
  permissionFor: () => "none",
};

/** A server command comes from no address and no browser. */
const SERVER_COMMAND_ORIGIN = { ip: null, userAgent: null } as const;

export interface ServerCommandsDependencies {
  readonly database: Database;
  readonly familyId: string;
  readonly clock: Clock;
  /** Where members reach the instance, which set-up links point to. */
  readonly origin: string;
  /** The commands store no file; the port is there for the module's avatars and for backups. */
  readonly files: FileStorage;
  /** `DATA_DIR`, which a backup target and a files folder must be outside of. */
  readonly dataFolder: string;
  /** The data folder's paths, with the files folder in use as the running server has them. */
  readonly paths: Pick<
    DataPaths,
    "backups" | "files" | "snapshotWork" | "filesRoot" | "filesFolderState" | "maps"
  >;
  /**
   * How the instance was installed, which a files folder's state names; `script`, as the config's
   * own default, when left out.
   */
  readonly installMethod?: InstallMethod;
  /** The server's release, written in an archive's `backup.json`. */
  readonly release: string;
  /**
   * The free space checked after a backup: the least of the data folder's and the files folder's
   * disks by default.
   */
  readonly freeSpace?: FreeSpace;
  /** `LOCATION_MAP_SOURCE`: the one build the map file is cut from instead of Protomaps' newest. */
  readonly mapBuildSource?: string | undefined;
  /** Where map files are cut from; the internet by default, tests pass fakes. */
  readonly mapSources?: MapSources;
  readonly passwordHasher?: PasswordHasher;
  /** The instance's secret key, loaded as the running server loads it. */
  readonly secretKey: Uint8Array;
  /** The language of a member who chose none, which their alerts are in. */
  readonly defaultLanguage: Language;
  /** web-push's by default; tests pass a fake, which reaches no push service. */
  readonly pushSender?: PushSender;
  /** SMTP by default; tests pass a fake, which reaches no mail server. */
  readonly mailSender?: MailSender;
  readonly logger: Logger;
}

/**
 * The server's commands (docs/installation/decisions/0011-admin-commands.md), run as their own
 * process on the running server's database; each writes its audit entry by "server command"
 * (docs/accounts-and-access/decisions/0024-server-commands-in-audit-log.md).
 */
export interface ServerCommands {
  /** The first admin's one-time set-up link, while no admin exists. */
  setupLink(): IssuedSetupLink;
  /**
   * A locked-out admin's one-time, 1-hour link to set a new password; settles once every other
   * enabled admin's alert is sent, its pushes and emails included.
   */
  resetAdmin(username: string): Promise<IssuedSetupLink>;
  /**
   * Takes a snapshot (docs/installation/updates-and-backups.md#backups): `manual` by default,
   * `pre-update` for the installer before it swaps releases. Throws `BackupBusyError` while
   * another backup runs, `SnapshotFailedError` when it fails.
   */
  backup(kind: CommandSnapshotKind): Promise<Snapshot>;
  /** Sets the folder off the server; throws `BackupTargetRefusedError` for one it can't use. */
  setBackupTarget(folder: string): Promise<BackupTarget>;
  clearBackupTarget(): void;
  currentBackupTarget(): BackupTarget | undefined;
  /** The files folder in use, and the one the next start of the server moves the files to. */
  currentFilesFolder(): Promise<FilesFolder>;
  /**
   * Keeps the folder for the next start of the server, which moves the files there; throws
   * `FilesFolderRefusedError` for one it can't use.
   */
  chooseFilesFolder(folder: string): Promise<FilesFolder>;
  /** Moves the files back to the data folder at the next start; cancels a pending move. */
  useDataFolderForFiles(): Promise<FilesFolder>;
  /**
   * Restores a snapshot or an archive over the data, keeping the current data as a `pre-restore`
   * snapshot (docs/installation/updates-and-backups.md#restore). The caller holds the data
   * volume's lock. Throws `RestoreRefusedError`, having changed nothing, or
   * `RestoreInterruptedError`.
   */
  restore(request: RestoreRequest): Promise<RestoreResult>;
  /** The map file in use (docs/location/maps.md#the-map-file); undefined before the first. */
  currentMapFile(): InstalledMapFile | undefined;
  /**
   * The size of the area's map file from the newest build, with the free space and the upload
   * reserve. Throws InvalidMapArea or MapSourceUnavailable.
   */
  measureMapArea(area: MapArea): Promise<MapSize>;
  /**
   * Downloads and installs the area's map file; the running server serves it within a second.
   * Throws MapDownloadRunning while the server's download runs, NotEnoughSpace, InvalidMapArea,
   * MapSourceUnavailable, MapSourceChanged or MapCheckFailed, leaving the file before it in use.
   */
  downloadMapArea(
    area: MapArea,
    onProgress: (bytesDone: number, bytesTotal: number) => void,
  ): Promise<InstalledMapFile>;
}

/** The snapshots a server command takes; the daily one is the server's own. */
export type CommandSnapshotKind = "manual" | "pre-update";

/** What a restore needs beyond the commands' own dependencies. */
export type RestoreRequest = Pick<
  RestoreDependencies,
  "source" | "workingFolder" | "paths" | "migrationsFolder" | "keySource" | "releaseData"
>;

export function createServerCommands(dependencies: ServerCommandsDependencies): ServerCommands {
  const { database, familyId, clock, logger } = dependencies;
  // Sockets of the running server are another process's: they close at their next session check.
  // A session the command ends still ends its push subscription here.
  const sessionEnded = new SessionEndedHook();
  const familySettings = new FamilySettings({ db: database.db, familyId });
  // Accounts is built below; recipients are read only at delivery.
  const recipients = accountRecipients(
    () => accounts.listMembers,
    familyId,
    dependencies.defaultLanguage,
    () => familySettings.current().timeZone,
  );
  const webPush = createWebPushPlatform({
    db: database.db,
    familyId,
    clock,
    secretKey: dependencies.secretKey,
    origin: dependencies.origin,
    defaultLanguage: dependencies.defaultLanguage,
    sessionEnded,
    activeSessionIds: { list: () => accounts.sessionIds(familyId) },
    recipients,
    ...(dependencies.pushSender === undefined ? {} : { sender: dependencies.pushSender }),
    logger,
  });
  // The same mail server as the server's, read from the database at each send.
  const email = createEmailPlatform({
    db: database.db,
    familyId,
    clock,
    secretKey: dependencies.secretKey,
    origin: dependencies.origin,
    familyName: () => familySettings.current().name,
    defaultLanguage: dependencies.defaultLanguage,
    logger,
    ...(dependencies.mailSender === undefined ? {} : { sender: dependencies.mailSender }),
  });
  const channels = createNotificationChannels({
    db: database.db,
    familyId,
    clock,
    webPush,
    email: { sender: email.sender, layout: email.layout },
    defaultLanguage: dependencies.defaultLanguage,
    logger,
  });
  // Its own notifications on the same database, through the same channels and gate as the server's.
  // No signal reaches the server's open screens: they show an alert on their next fetch
  // (docs/notifications/spec.md#admin-alerts).
  const notifications = createNotificationsPlatform({
    db: database.db,
    familyId,
    clock,
    registry: new ModuleRegistry([]),
    moduleAccess: noModuleAccess,
    recipients,
    publishChanged: () => undefined,
    logger,
    channels,
  });
  const accounts = createAccountsModule({
    database,
    release: dependencies.release,
    clock,
    origin: dependencies.origin,
    sessionEnded,
    // The commands run in a process of their own, with no open screens to tell.
    membersChanged: { membersChanged: () => undefined },
    audit: new AuditLog({ db: database.db, familyId, clock }),
    securitySettings: new SecuritySettings({ db: database.db, familyId, clock }),
    familyProfile: familySettings,
    files: dependencies.files,
    modulePermissions: noModulePermissions,
    memberData: noMemberDataRemover,
    memberTimeZones: noMemberTimeZones,
    memberProfiles: noMemberProfiles,
    adminResetAlert: deliveredAdminResetAlert(notifications.delivery, logger),
    secretKey: dependencies.secretKey,
    // The commands sign no one in, from the app or otherwise.
    allowedAppRedirectUris: [],
    // The commands make no avatar; a slot of their own, as they run in a process of their own.
    avatarProcessor: new SharpAvatarProcessor(mediaLimit(), new SharpImages()),
    ...(dependencies.passwordHasher === undefined
      ? {}
      : { passwordHasher: dependencies.passwordHasher }),
  });
  const freeSpace =
    dependencies.freeSpace ??
    new StatfsFreeSpace([dependencies.dataFolder, dependencies.paths.filesRoot]);
  const fileSettings = new FileSettings({ db: database.db, familyId, clock });
  const freeSpaceWatch = new FreeSpaceWatch({
    db: database.db,
    familyId,
    freeSpace,
    fileSettings,
    delivery: notifications.delivery,
    clock,
    logger,
  });
  const backups = new BackupService({
    database,
    files: dependencies.files,
    paths: dependencies.paths,
    dataFolder: dependencies.dataFolder,
    secretKey: dependencies.secretKey,
    release: dependencies.release,
    freeSpaceWatch,
    delivery: notifications.delivery,
    clock,
    logger,
    holder: "command",
  });
  // The download runs in this process, as a backup does, on the same store, extractor and lock as
  // the server's: the two never run together, and the server reads the new map.json within a
  // second. Asking the running server instead would need a session the command doesn't have.
  const { downloads: mapDownloads } = wireMapFile({
    mapsFolder: dependencies.paths.maps,
    diskSpace: {
      freeBytes: () => freeSpace.availableBytes(),
      reserveBytes: () => fileSettings.current().freeSpaceReserveBytes,
      checkFreeSpace: () => freeSpaceWatch.check(),
    },
    clock,
    log: logger,
    sources:
      dependencies.mapSources ??
      internetMapSources({
        release: dependencies.release,
        mapBuildSource: dependencies.mapBuildSource,
      }),
  });
  // The state file is the running server's too: a choice here is what Settings › Files shows, and
  // the server's next start moves the files.
  const filesFolders = new FilesFolders({
    dataFolder: dependencies.dataFolder,
    stateFile: dependencies.paths.filesFolderState,
    installMethod: dependencies.installMethod ?? "script",
    backupTarget: () => backups.currentTarget(),
  });
  return {
    setupLink: () => accounts.issueFirstAdminSetupLink.execute(familyId, SERVER_COMMAND_ORIGIN),
    resetAdmin: async (username) => {
      const link = await accounts.resetAdmin.execute(familyId, username, SERVER_COMMAND_ORIGIN);
      // The alerts' pushes and emails are queued; the process exits once the command answers.
      await channels.idle();
      return link;
    },
    backup: async (kind) => {
      try {
        return await backups.takeSnapshot(kind);
      } finally {
        // The free space check after it, failed or not, may alert; its pushes and emails are queued.
        await channels.idle();
      }
    },
    setBackupTarget: (folder) => backups.setTarget(folder),
    clearBackupTarget: () => {
      backups.clearTarget();
    },
    currentBackupTarget: () => backups.currentTarget(),
    currentFilesFolder: () => filesFolders.current(),
    chooseFilesFolder: (folder) => filesFolders.choose(folder),
    useDataFolderForFiles: () => filesFolders.useDataFolder(),
    restore: (request) =>
      restoreBackup({
        ...request,
        dataFolder: dependencies.dataFolder,
        database,
        backups,
        freeSpace,
        clock,
        logger,
        releaseData: async () => {
          // The pre-restore snapshot's free space check may have queued alert pushes and emails.
          await channels.idle();
          await request.releaseData();
        },
      }),
    currentMapFile: () => mapDownloads.current(),
    measureMapArea: (area) => mapDownloads.measure(area),
    downloadMapArea: async (area, onProgress) => {
      try {
        return await mapDownloads.download(area, onProgress);
      } finally {
        // The free space check after it may alert; its pushes and emails are queued.
        await channels.idle();
      }
    },
  };
}
