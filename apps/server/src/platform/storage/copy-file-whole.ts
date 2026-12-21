import {
  closeSync,
  createReadStream,
  fsyncSync,
  openSync,
  readSync,
  rmSync,
  writeSync,
} from "node:fs";
import { open, rm } from "node:fs/promises";

// Unlike `copyFile`, these copies never change the owner: libuv's copy calls fchown on the new file,
// which the systemd unit's syscall filter (~@privileged) kills the server for
// (deploy/systemd/nothomealone.service). The server owns both files anyway.

/** The synchronous copy's buffer: few calls for a large database, little memory held. */
const SYNC_CHUNK_BYTES = 1024 * 1024;

/**
 * Copies `from` to a new file at `to`, created exclusively with `mode` (through the umask, as
 * open's is), and syncs it before it closes. A failure after `to` was created leaves no file there;
 * an existing `to` fails it untouched.
 */
export async function copyFileWhole(from: string, to: string, mode: number): Promise<void> {
  const target = await open(to, "wx", mode);
  try {
    try {
      await target.writeFile(createReadStream(from));
      await target.sync();
    } finally {
      await target.close();
    }
  } catch (error) {
    await rm(to, { force: true });
    throw error;
  }
}

/** {@link copyFileWhole}, synchronously, for the pre-migration copy taken before the server listens. */
export function copyFileWholeSync(from: string, to: string, mode: number): void {
  const source = openSync(from, "r");
  try {
    const target = openSync(to, "wx", mode);
    try {
      try {
        copyBytesSync(source, target);
        fsyncSync(target);
      } finally {
        closeSync(target);
      }
    } catch (error) {
      rmSync(to, { force: true });
      throw error;
    }
  } finally {
    closeSync(source);
  }
}

function copyBytesSync(source: number, target: number): void {
  const buffer = Buffer.allocUnsafe(SYNC_CHUNK_BYTES);
  for (;;) {
    const read = readSync(source, buffer, 0, buffer.length, null);
    if (read === 0) return;
    for (let written = 0; written < read;) {
      written += writeSync(target, buffer, written, read - written);
    }
  }
}
