import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { open, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { mapFileSchema, type MapFile } from "@nothomealone/contracts";
import { z } from "zod";

/**
 * The family's map file as `map.json` records it: the contract's MapFile and the name of the
 * `.pmtiles` file beside it.
 */
export interface MapFileRecord extends MapFile {
  readonly fileName: string;
}

/** The record of the map file in use; the `.pmtiles` it names is the only one that stays. */
const RECORD = "map.json";
/** Written whole before it is renamed over `map.json`; the sweep removes one left by a crash. */
const RECORD_PART = `${RECORD}.part`;
/** What a write leaves when it stops halfway: the extractor's own and the record's. */
const PART_SUFFIX = ".part";
const MAP_FILE = /^map-[0-9a-f-]{36}\.pmtiles$/;
/** A map file's address index beside it, `map-<id>.names.sqlite`, made from it. */
const INDEX_SUFFIX = ".names.sqlite";
const PRIVATE_FOLDER = 0o700;

const recordSchema = mapFileSchema.extend({ fileName: z.string().regex(MAP_FILE) });

/**
 * The family's map file in `<data>/maps/` (docs/location/maps.md#the-map-file): one instance has
 * one family, so one map file. A download writes a new file beside the one serving, then
 * {@link install} switches `map.json` to it in one rename, so a reader sees the old file or the
 * new one, never a half-written one. The folder is out of backups; nothing else is kept in it but
 * the map file's address index, made from it (map-file-address-search.ts).
 */
export class MapFileStore {
  readonly #folder: string;

  constructor(folder: string) {
    this.#folder = folder;
  }

  /** The map file in use; undefined before the first download, or when `map.json` is unreadable. */
  current(): MapFileRecord | undefined {
    const record = this.#record();
    return typeof record === "object" ? record : undefined;
  }

  #record(): MapFileRecord | "none" | "unreadable" {
    let text: string;
    try {
      text = readFileSync(join(this.#folder, RECORD), "utf8");
    } catch (error) {
      return isMissing(error) ? "none" : "unreadable";
    }
    try {
      const parsed = recordSchema.safeParse(JSON.parse(text));
      return parsed.success ? parsed.data : "unreadable";
    } catch {
      return "unreadable";
    }
  }

  /** The path of a map file in the folder, as `map.json` names it. */
  pathOf(fileName: string): string {
    return join(this.#folder, fileName);
  }

  /**
   * A fresh path in the folder for the extractor to write a new map file to, which doesn't exist;
   * the folder is made first. Its name goes into the record {@link install} takes.
   */
  newFilePath(): string {
    mkdirSync(this.#folder, { recursive: true, mode: PRIVATE_FOLDER });
    return join(this.#folder, `map-${randomUUID()}.pmtiles`);
  }

  /**
   * Makes the record's file the one in use: `map.json` is written aside, synced, renamed over the
   * old one and the folder synced, so a power loss leaves the old record or the new; then the
   * file before it is deleted. A reader still holding the old file open reads it to the end. A
   * failure before the switch deletes the new file, so it doesn't hold its space until the next
   * start, and the one before it stays in use.
   */
  async install(record: MapFileRecord): Promise<void> {
    const parsed = recordSchema.parse(record);
    const previous = this.current();
    const part = join(this.#folder, RECORD_PART);
    try {
      mkdirSync(this.#folder, { recursive: true, mode: PRIVATE_FOLDER });
      const handle = await open(part, "w", 0o600);
      try {
        await handle.writeFile(`${JSON.stringify(parsed, null, 2)}\n`);
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(part, join(this.#folder, RECORD));
    } catch (error) {
      await rm(this.pathOf(parsed.fileName), { force: true });
      await rm(part, { force: true, recursive: true });
      throw error;
    }
    await syncFolder(this.#folder);
    if (previous !== undefined && previous.fileName !== parsed.fileName) {
      await rm(this.pathOf(previous.fileName), { force: true });
    }
  }

  /**
   * At start, before any download runs: deletes what a stopped download or install left, the
   * `.part` files, and every map file `map.json` doesn't name with its address index. A `map.json`
   * this release can't read deletes no map file, as one of them may be in use: a download replaces
   * them all. A missing folder has nothing to sweep.
   */
  sweep(): void {
    let names: string[];
    try {
      names = readdirSync(this.#folder);
    } catch {
      return;
    }
    const record = this.#record();
    const keepsMapFile = (name: string): boolean =>
      record === "unreadable" || (typeof record === "object" && name === record.fileName);
    for (const name of names) {
      const stale =
        name.endsWith(PART_SUFFIX) ||
        (name.endsWith(".pmtiles") && !keepsMapFile(name)) ||
        (name.endsWith(INDEX_SUFFIX) && !keepsMapFile(name.replace(INDEX_SUFFIX, ".pmtiles")));
      if (stale) rmSync(join(this.#folder, name), { force: true, recursive: true });
    }
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** Makes the rename into the folder survive a power loss. */
async function syncFolder(folder: string): Promise<void> {
  const handle = await open(folder, "r");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}
