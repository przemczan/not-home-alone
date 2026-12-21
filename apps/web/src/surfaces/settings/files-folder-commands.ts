import { shellQuoted } from "./backup-commands.ts";

/**
 * What Settings › Files hands the admin to copy so the server can write the files folder they chose
 * (docs/architecture/decisions/0008-file-storage.md): the install script's `nothomealone` wrapper,
 * or a Compose mount for the container.
 */

/** The folder on the server a container install mounts; the admin's to fill in. */
export const HOST_FOLDER = "/path/on/host";

/** The folder inside the container a container install is told to choose. */
export const CONTAINER_FILES_FOLDER = "/files";

/** The user the container's service runs as, which must own the mounted folder. */
const CONTAINER_UID = 10001;

/** Gives the service the folder, owned by it, on a script install. */
export function filesFolderCommand(folder: string): string {
  return `sudo nothomealone files-folder ${shellQuoted(folder)}`;
}

/** The line to add under the service's `volumes:` in the Compose file. */
export function filesFolderVolume(folder: string): string {
  return `- ${HOST_FOLDER}:${folder}`;
}

/** Makes the container's user own the folder on the server. */
export const filesFolderOwnerCommand = `sudo chown ${String(CONTAINER_UID)}:${String(CONTAINER_UID)} ${HOST_FOLDER}`;
