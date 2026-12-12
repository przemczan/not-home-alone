import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Fails, naming the file, unless its bytes have the pinned SHA-256. */
export function checkHash(bytes: Uint8Array, expected: string, name: string): void {
  const actual = sha256(bytes);
  if (actual !== expected) {
    throw new Error(`${name} has SHA-256 ${actual}, but ${expected} is pinned: refusing it.`);
  }
}

async function cachedCopy(file: string, expected: string): Promise<boolean> {
  try {
    return sha256(await readFile(file)) === expected;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
    throw error;
  }
}

/**
 * Downloads `url` to `file`, unless a copy with the pinned hash is there already, and refuses a
 * download whose SHA-256 isn't the pinned one. A partial or refused download never takes `file`'s
 * place.
 */
export async function downloadPinned(url: string, file: string, expected: string): Promise<void> {
  if (await cachedCopy(file, expected)) return;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not download ${url}: ${String(response.status)} ${response.statusText}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  checkHash(bytes, expected, url);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(`${file}.partial`, bytes);
  await rename(`${file}.partial`, file);
}
