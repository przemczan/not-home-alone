import type { InstallMethod } from "@nothomealone/contracts";

/**
 * The server commands Settings › Backups hands the admin to copy, in the form the install runs
 * them (docs/installation/updates-and-backups.md#settings--backups): the install script's
 * `nothomealone` wrapper, or the container's through Compose.
 */

/** The service's name in the Compose file, and the command inside its image. */
const COMPOSE_SERVICE = "nothomealone";

/** Restores a kept snapshot; in the container, with the service stopped around it (ADR 0021). */
export function restoreCommand(installMethod: InstallMethod, snapshotPath: string): string {
  const restore = `nothomealone restore ${shellQuoted(snapshotPath)}`;
  if (installMethod === "script") return `sudo ${restore}`;
  return [
    `docker compose stop ${COMPOSE_SERVICE}`,
    `docker compose run --rm ${COMPOSE_SERVICE} ${restore}`,
    `docker compose start ${COMPOSE_SERVICE}`,
  ].join(" && ");
}

/** Sets the folder off the server; `<folder>` is the admin's to fill in. */
export function backupTargetCommand(installMethod: InstallMethod): string {
  const backupTarget = "nothomealone backup-target <folder>";
  return installMethod === "script"
    ? `sudo ${backupTarget}`
    : `docker compose exec ${COMPOSE_SERVICE} ${backupTarget}`;
}

/** The path as one shell word: as it is when it needs no quoting, else in single quotes. */
export function shellQuoted(path: string): string {
  if (/^[\w./-]+$/.test(path)) return path;
  return `'${path.replaceAll("'", String.raw`'\''`)}'`;
}
