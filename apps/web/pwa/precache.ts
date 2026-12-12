import { createHash } from "node:crypto";
import type { Precache } from "./app-cache.ts";

/** A file the build writes, by its URL path, such as `/assets/index-abc123.js`. */
export interface BuildFile {
  readonly path: string;
  readonly contents: string | Uint8Array;
}

/**
 * The precache of a build: its files in a stable order, and a version that changes whenever any
 * file's path or contents does. Unhashed files such as `index.html` and the manifest count by
 * their contents, so any change to the build makes a new cache.
 */
export function precacheFor(files: readonly BuildFile[]): Precache {
  const sorted = files.toSorted((first, second) => (first.path < second.path ? -1 : 1));
  const hash = createHash("sha256");
  for (const file of sorted) {
    hash.update(`${file.path}\0${String(Buffer.byteLength(file.contents))}\0`);
    hash.update(file.contents);
  }
  return { version: hash.digest("hex").slice(0, 16), files: sorted.map((file) => file.path) };
}
