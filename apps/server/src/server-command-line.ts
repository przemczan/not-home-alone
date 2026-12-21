import { mapAreaSchema, mapDetails, type FilesFolder } from "@nothomealone/contracts";
import { AdminAlreadyExists, NotAnAdmin } from "./modules/accounts/index.ts";
import {
  InvalidMapArea,
  MapCheckFailed,
  MapDownloadRunning,
  MapSourceChanged,
  MapSourceUnavailable,
  NotEnoughSpace,
  type InstalledMapFile,
  type MapArea,
  type MapSize,
} from "./modules/location/index.ts";
import {
  BackupBusyError,
  BackupTargetRefusedError,
  SnapshotFailedError,
} from "./platform/backups/index.ts";
import { FilesFolderRefusedError } from "./platform/storage/files-folder.ts";
import type { ServerCommands } from "./server-commands.ts";

export const RESTORE_USAGE = "cli.js restore <snapshot folder | snapshot name | archive.tar>";

export const CHECK_MIGRATIONS_USAGE =
  "cli.js check-migrations [--running-journal <the running release's _journal.json>]";

export const USAGE = [
  "Usage: cli.js setup-link",
  "       cli.js reset-admin <username>",
  "       cli.js backup [--pre-update]",
  "       cli.js backup-target [<folder> | --clear]",
  "       cli.js map-area [--country <code> | --box <west,south,east,north>] [--detail zoom-12|full] [--world] [--yes]",
  "       cli.js files-folder [<folder> | --data-folder]",
  `       ${RESTORE_USAGE}`,
  `       ${CHECK_MIGRATIONS_USAGE}`,
].join("\n");

/** Runs a command and answers the text it prints; `output` hears what it says on the way. */
export type Command = (commands: ServerCommands, output: CommandOutput) => string | Promise<string>;

/** Where a long command prints its steps as they happen, such as a download's progress. */
export interface CommandOutput {
  progress(line: string): void;
}

/** For a caller that shows no steps. */
const quiet: CommandOutput = { progress: () => undefined };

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
 * - `map-area` prints the map file in use, or "no map file"; with an area it prints the area's
 *   size, the build's day, the free space and the upload reserve, and with `--yes` downloads it,
 *   printing its progress (docs/location/maps.md#the-map-file).
 * - `files-folder <folder>` keeps the folder for the server's next start, which moves the uploaded
 *   files and their snapshots there; `--data-folder` moves them back to `DATA_DIR`. Each, and the
 *   command alone, prints the files folder in use and, on a second line, the move still pending.
 */
export function commandOf(args: readonly string[]): Command | undefined {
  if (args[0] === "map-area") return mapAreaCommand(args.slice(1));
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

interface MapAreaArguments {
  readonly country?: string;
  readonly box?: string;
  readonly detail?: string;
  readonly world: boolean;
  readonly yes: boolean;
}

/**
 * `map-area`: alone, the map file in use; with `--country <code>` or `--box <w,s,e,n>` and/or
 * `--world`, the area's size before downloading, and with `--yes` the download. A box's detail is
 * `full` unless `--detail` says otherwise, a country's `zoom-12`, as the Settings screen picks
 * them. The admin confirms with `--yes` rather than at a prompt, as the wrapper runs commands with
 * no terminal on stdin.
 */
function mapAreaCommand(args: readonly string[]): Command | undefined {
  const parsed = mapAreaArgumentsOf(args);
  if (parsed === undefined) return undefined;
  if (parsed.country === undefined && parsed.box === undefined && !parsed.world) {
    if (parsed.detail !== undefined || parsed.yes) return undefined;
    return (commands) => currentMapFileText(commands.currentMapFile());
  }
  const area = mapAreaOf(parsed);
  if (area === undefined) return undefined;
  return async (commands, output) => {
    const size = await commands.measureMapArea(area);
    const sizeLines = mapSizeLines(area, size);
    const fits = size.freeBytes - size.bytes >= size.reserveBytes;
    if (!parsed.yes) {
      return [
        ...sizeLines,
        fits
          ? "Run the command again with --yes to download it."
          : "It would leave less free space than the upload reserve: free some space or pick a smaller area.",
      ].join("\n");
    }
    for (const line of sizeLines) output.progress(line);
    const installed = await commands.downloadMapArea(area, progressPrinter(output));
    return `Map file installed: ${mapFileText(installed)}. The server serves it within a second.`;
  };
}

function mapAreaArgumentsOf(args: readonly string[]): MapAreaArguments | undefined {
  const values: { country?: string; box?: string; detail?: string } = {};
  let world = false;
  let yes = false;
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    if (flag === "--world" || flag === "--yes") {
      if (flag === "--world" ? world : yes) return undefined;
      if (flag === "--world") world = true;
      else yes = true;
      continue;
    }
    const key =
      flag === "--country"
        ? "country"
        : flag === "--box"
          ? "box"
          : flag === "--detail"
            ? "detail"
            : undefined;
    const value = args[index + 1];
    if (key === undefined || value === undefined || values[key] !== undefined) return undefined;
    values[key] = value;
    index += 1;
  }
  if (values.country !== undefined && values.box !== undefined) return undefined;
  return { ...values, world, yes };
}

function mapAreaOf(parsed: MapAreaArguments): MapArea | undefined {
  const detail = parsed.detail ?? (parsed.box === undefined ? "zoom-12" : "full");
  if (!(mapDetails as readonly string[]).includes(detail)) return undefined;
  let region: unknown = null;
  if (parsed.country !== undefined) {
    region = { kind: "country", code: parsed.country.toUpperCase(), detail };
  } else if (parsed.box !== undefined) {
    const edges = parsed.box
      .split(",")
      .map((edge) => (edge.trim() === "" ? Number.NaN : Number(edge)));
    if (edges.length !== 4 || edges.some((edge) => !Number.isFinite(edge))) return undefined;
    const [west, south, east, north] = edges;
    region = { kind: "box", west, south, east, north, detail };
  } else if (parsed.detail !== undefined) {
    return undefined;
  }
  const area = mapAreaSchema.safeParse({ region, world: parsed.world });
  return area.success ? area.data : undefined;
}

/** A line at each tenth of the download, and at its end. */
function progressPrinter(output: CommandOutput): (bytesDone: number, bytesTotal: number) => void {
  let tenthsPrinted = -1;
  return (bytesDone, bytesTotal) => {
    const tenths = bytesTotal === 0 ? 10 : Math.floor((bytesDone / bytesTotal) * 10);
    if (tenths <= tenthsPrinted) return;
    tenthsPrinted = tenths;
    output.progress(
      `Downloaded ${bytesText(bytesDone)} of ${bytesText(bytesTotal)} (${String(tenths * 10)}%)`,
    );
  };
}

function currentMapFileText(file: InstalledMapFile | undefined): string {
  return file === undefined ? "no map file" : mapFileText(file);
}

function mapFileText(file: InstalledMapFile): string {
  return `${areaText(file.area)}, build ${file.buildDate}, ${bytesText(file.bytes)}, downloaded ${file.downloadedAt}`;
}

function mapSizeLines(area: MapArea, size: MapSize): string[] {
  return [
    `Map area: ${areaText(area)}`,
    `Build: ${size.buildDate}`,
    `Size: ${bytesText(size.bytes)}`,
    `Free space: ${bytesText(size.freeBytes)}, of which uploads keep ${bytesText(size.reserveBytes)} in reserve`,
  ];
}

function areaText(area: MapArea): string {
  const region = area.region;
  const detail =
    region === null ? "" : region.detail === "full" ? " at full detail" : " at zoom 12";
  const regionText =
    region === null
      ? undefined
      : region.kind === "country"
        ? `country ${region.code}${detail}`
        : `box ${[region.west, region.south, region.east, region.north].join(",")}${detail}`;
  const worldText = area.world ? "the world at zoom 0-8" : undefined;
  return [regionText, worldText].filter((part) => part !== undefined).join(", with ");
}

const MEGABYTE = 1_000_000;
const GIGABYTE = 1_000_000_000;

/** In MB below a gigabyte, else in GB, as the Settings screen shows sizes. */
function bytesText(bytes: number): string {
  return bytes < GIGABYTE
    ? `${(bytes / MEGABYTE).toFixed(1)} MB`
    : `${(bytes / GIGABYTE).toFixed(2)} GB`;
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
  output: CommandOutput = quiet,
): Promise<CommandOutcome> {
  try {
    return { exitCode: 0, stdout: await command(commands, output) };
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
    error instanceof InvalidMapArea ||
    error instanceof MapDownloadRunning ||
    error instanceof NotEnoughSpace ||
    error instanceof MapSourceUnavailable ||
    error instanceof MapSourceChanged ||
    error instanceof MapCheckFailed ||
    error instanceof FilesFolderRefusedError
  );
}
