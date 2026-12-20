import type { FilesFolder } from "@nothomealone/contracts";
import { AdminAlreadyExists, NotAnAdmin } from "./modules/accounts/index.ts";
import {
  BackupBusyError,
  BackupTargetRefusedError,
  SnapshotFailedError,
} from "./platform/backups/index.ts";
import { FilesFolderRefusedError } from "./platform/storage/files-folder.ts";
import type { ServerCommands } from "./server-commands.ts";

export const RESTORE_USAGE = "cli.js restore <snapshot folder | snapshot name | archive.tar>";

export const USAGE = [
  "Usage: cli.js setup-link",
  "       cli.js reset-admin <username>",
  "       cli.js backup [--pre-update]",
  "       cli.js backup-target [<folder> | --clear]",
  "       cli.js files-folder [<folder> | --data-folder]",
  `       ${RESTORE_USAGE}`,
].join("\n");

/** Runs a command and answers the text it prints. */
export type Command = (commands: ServerCommands) => string | Promise<string>;

/**
 * The command the arguments name; undefined for arguments no command takes.
 *
 * - `setup-link` prints the first admin's one-time set-up link while no admin exists.
 * - `reset-admin <username>` prints a locked-out admin's one-time, 1-hour link to set a new password.
 * - `backup` takes a manual snapshot and prints its folder
 *   (docs/installation/updates-and-backups.md#backups); `--pre-update` takes the installer's
 *   `pre-update` snapshot instead, before it swaps releases.
 * - `backup-target <folder>` sets the folder off the server, `--clear` unsets it, and alone it
 *   prints the folder, or "not set".
 * - `files-folder <folder>` keeps the folder for the server's next start, which moves the uploaded
 *   files and their snapshots there; `--data-folder` moves them back to `DATA_DIR`. Each, and the
 *   command alone, prints the files folder in use and, on a second line, the move still pending.
 */
export function commandOf(args: readonly string[]): Command | undefined {
  const [name, argument, ...rest] = args;
  if (rest.length > 0) return undefined;
  switch (name) {
    case "setup-link":
      return argument === undefined ? (commands) => commands.setupLink().url : undefined;
    case "reset-admin":
      return argument === undefined
        ? undefined
        : async (commands) => (await commands.resetAdmin(argument)).url;
    case "backup":
      return backupCommand(argument);
    case "backup-target":
      return backupTargetCommand(argument);
    case "files-folder":
      return filesFolderCommand(argument);
    default:
      return undefined;
  }
}

function backupCommand(argument: string | undefined): Command | undefined {
  if (argument === undefined) return async (commands) => (await commands.backup("manual")).path;
  if (argument === "--pre-update") {
    return async (commands) => (await commands.backup("pre-update")).path;
  }
  return undefined;
}

function backupTargetCommand(argument: string | undefined): Command {
  if (argument === undefined) {
    return (commands) => commands.currentBackupTarget()?.folder ?? "not set";
  }
  if (argument === "--clear") {
    return (commands) => {
      commands.clearBackupTarget();
      return "not set";
    };
  }
  return async (commands) => (await commands.setBackupTarget(argument)).folder;
}

function filesFolderCommand(argument: string | undefined): Command {
  if (argument === undefined) {
    return async (commands) => filesFolderLines(await commands.currentFilesFolder());
  }
  if (argument === "--data-folder") {
    return async (commands) => filesFolderLines(await commands.useDataFolderForFiles());
  }
  return async (commands) => filesFolderLines(await commands.chooseFilesFolder(argument));
}

/**
 * The folder in use alone on the first line, which the script install's wrapper compares after the
 * restart that moves the files; a pending move on the second.
 */
function filesFolderLines(folder: FilesFolder): string {
  if (folder.wanted === null) return folder.inUse;
  const access = folder.accessNeeded ? ", once the server can write it" : "";
  return `${folder.inUse}\nmoves to ${folder.wanted} at the next start${access}`;
}

/** What a command ends with: its exit code, and what it prints to stdout or stderr. */
export type CommandOutcome =
  | { readonly exitCode: 0; readonly stdout: string }
  | { readonly exitCode: 1; readonly stderr: string };

/**
 * Runs the command; a refusal the admin can act on, such as a backup already running, exits 1 with
 * its reason. Any other error is the server's fault, and rejects.
 */
export async function runCommand(
  command: Command,
  commands: ServerCommands,
): Promise<CommandOutcome> {
  try {
    return { exitCode: 0, stdout: await command(commands) };
  } catch (error) {
    if (!isRefusal(error)) throw error;
    return { exitCode: 1, stderr: error.message };
  }
}

function isRefusal(error: unknown): error is Error {
  return (
    error instanceof AdminAlreadyExists ||
    error instanceof NotAnAdmin ||
    error instanceof BackupBusyError ||
    error instanceof SnapshotFailedError ||
    error instanceof BackupTargetRefusedError ||
    error instanceof FilesFolderRefusedError
  );
}
