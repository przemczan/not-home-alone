// Reads the service user's files as root without being fooled by them
// (docs/installation/updates-and-backups.md#the-helper-service). The app writes the request and the
// downloads into its own 0700 folders; the service user could swap a name for a link, a FIFO or a
// hard link to a root file at any moment. So the folder is opened once without following a link,
// every file is opened through that open folder without following one either, and only what was
// checked on the open file is copied: verify reads the copy, never the name again.
import { constants, type Stats } from "node:fs";
import { open, readFile, type FileHandle } from "node:fs/promises";

export type PinnedFileProblem = "missing" | "unsafe" | "too-large";

export class PinnedFileError extends Error {
  override readonly name = "PinnedFileError";
  readonly problem: PinnedFileProblem;

  constructor(problem: PinnedFileProblem, message: string) {
    super(message);
    this.problem = problem;
  }
}

/** The service user, by the uid its folders and files must have. */
export interface Owner {
  readonly uid: number;
}

const COPY_CHUNK = 1024 * 1024;

function codeOf(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}

/** The user's uid as /etc/passwd lists it. */
export async function ownerFromPasswd(passwdFile: string, user: string): Promise<Owner> {
  const text = await readFile(passwdFile, "utf8");
  for (const line of text.split("\n")) {
    const [name, , uid] = line.split(":");
    if (name !== user) continue;
    if (uid === undefined || !/^\d+$/.test(uid)) break;
    return { uid: Number(uid) };
  }
  throw new Error(`${passwdFile} has no user ${user}`);
}

/** A file opened through a PinnedFolder and checked; its size is the size it was checked at. */
export class PinnedFile {
  readonly #handle: FileHandle;
  readonly #name: string;
  readonly #maxBytes: number;
  readonly size: number;

  constructor(handle: FileHandle, name: string, size: number, maxBytes: number) {
    this.#handle = handle;
    this.#name = name;
    this.size = size;
    this.#maxBytes = maxBytes;
  }

  /** The open file's bytes, within the cap: for a file small enough to copy into memory. */
  async read(): Promise<Buffer> {
    const buffer = Buffer.alloc(this.#maxBytes + 1);
    let length = 0;
    for (;;) {
      const { bytesRead } = await this.#handle.read(buffer, length, buffer.length - length, length);
      if (bytesRead === 0) break;
      length += bytesRead;
      if (length > this.#maxBytes) {
        throw new PinnedFileError("too-large", `${this.#name} grew past ${this.#maxBytes} bytes`);
      }
    }
    return buffer.subarray(0, length);
  }

  /** Copies the open file into a new file at `destination` (mode 0600), within the cap. */
  async copyTo(destination: string): Promise<void> {
    const target = await open(destination, "wx", 0o600);
    try {
      const buffer = Buffer.alloc(COPY_CHUNK);
      let copied = 0;
      for (;;) {
        const { bytesRead } = await this.#handle.read(buffer, 0, buffer.length, copied);
        if (bytesRead === 0) break;
        copied += bytesRead;
        // The service user may still append to the file it owns: the cap holds for the copy.
        if (copied > this.#maxBytes) {
          throw new PinnedFileError("too-large", `${this.#name} grew past ${this.#maxBytes} bytes`);
        }
        await target.write(buffer, 0, bytesRead);
      }
      await target.sync();
    } finally {
      await target.close();
    }
  }

  async close(): Promise<void> {
    await this.#handle.close();
  }
}

/**
 * A folder of the service user's, opened without following a link and checked to be its own with
 * mode 0700, so nothing but it can change what is in it.
 */
export class PinnedFolder {
  readonly #handle: FileHandle;
  readonly #path: string;
  readonly #owner: Owner;

  private constructor(handle: FileHandle, path: string, owner: Owner) {
    this.#handle = handle;
    this.#path = path;
    this.#owner = owner;
  }

  static async open(path: string, owner: Owner): Promise<PinnedFolder> {
    let handle: FileHandle;
    try {
      handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    } catch (error) {
      const code = codeOf(error);
      if (code === "ENOENT") throw new PinnedFileError("missing", `There is no folder ${path}`);
      if (code === "ELOOP" || code === "ENOTDIR") {
        throw new PinnedFileError("unsafe", `${path} is not a folder but a link or a file`);
      }
      throw error;
    }
    try {
      const status = await handle.stat();
      if (status.uid !== owner.uid) {
        throw new PinnedFileError("unsafe", `${path} is not the service user's`);
      }
      if ((status.mode & 0o7777) !== 0o700) {
        throw new PinnedFileError("unsafe", `${path} has mode ${modeText(status.mode)}, not 0700`);
      }
    } catch (error) {
      await handle.close();
      throw error;
    }
    return new PinnedFolder(handle, path, owner);
  }

  /**
   * Opens `name` in the pinned folder, through /proc/self/fd so the folder can't be swapped by
   * then, and checks the open file: a regular file of the service user's, mode 0600, one link,
   * at most `maxBytes`.
   */
  async openFile(name: string, maxBytes: number): Promise<PinnedFile> {
    if (name === "" || name === "." || name === ".." || name.includes("/")) {
      throw new Error(`${name} is not a file name`);
    }
    const label = `${this.#path}/${name}`;
    let handle: FileHandle;
    try {
      // O_NONBLOCK so a FIFO opens at once, to be refused, rather than wait for a writer.
      handle = await open(
        `/proc/self/fd/${this.#handle.fd}/${name}`,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
    } catch (error) {
      const code = codeOf(error);
      if (code === "ENOENT") throw new PinnedFileError("missing", `There is no ${label}`);
      if (code === "ELOOP") throw new PinnedFileError("unsafe", `${label} is a link`);
      throw error;
    }
    try {
      const status = await handle.stat();
      const problem = fileProblem(status, this.#owner);
      if (problem !== null) throw new PinnedFileError("unsafe", `${label} ${problem}`);
      if (status.size > maxBytes) {
        throw new PinnedFileError("too-large", `${label} is over ${maxBytes} bytes`);
      }
      return new PinnedFile(handle, label, status.size, maxBytes);
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  async close(): Promise<void> {
    await this.#handle.close();
  }
}

function fileProblem(status: Stats, owner: Owner): string | null {
  if (!status.isFile()) return "is not a regular file";
  if (status.uid !== owner.uid) return "is not the service user's";
  if ((status.mode & 0o7777) !== 0o600) return `has mode ${modeText(status.mode)}, not 0600`;
  if (status.nlink !== 1) return `has ${status.nlink} hard links`;
  return null;
}

function modeText(mode: number): string {
  return `0${(mode & 0o7777).toString(8)}`;
}
