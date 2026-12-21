import { existsSync, readdirSync, rmSync } from "node:fs";
import { rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import { bestMatches, type FoundAddress } from "../../domain/address-search.ts";
import type { AddressQuery, MapFileAddressSearch } from "../../ports/address-search.ts";
import { buildAddressIndex, createAddressIndex, searchAddressIndex } from "./address-index.ts";
import type { MapFileStore } from "./map-file-store.ts";
import { tilesAtHighestZoom, type WalkedTile } from "./pmtiles-tile-walk.ts";

/** The index of `map-<id>.pmtiles` is `map-<id>.names.sqlite` beside it. */
export const ADDRESS_INDEX_SUFFIX = ".names.sqlite";
/** Written whole under this name, then renamed; the maps folder's sweep deletes one left behind. */
const BUILDING_SUFFIX = ".part";
/** How often a build checks the map file is still the one in use, in tiles. */
const CHECK_EVERY_TILES = 256;

/** Where the build's start, end and failure are logged; pino's logger is one. */
export interface AddressIndexLog {
  info(details: object, message: string): void;
  warn(details: object, message: string): void;
}

/** The file name of a map file's index. */
export function addressIndexFileName(mapFileName: string): string {
  return mapFileName.replace(/\.pmtiles$/, ADDRESS_INDEX_SUFFIX);
}

/**
 * Address search on the family's map file (docs/location/places.md#address-search): the names the
 * server reads from the file, kept in an index file beside it in `<data>/maps/`, which, like the
 * map file, is public data left out of backups. The index is built in the background as soon as a
 * map file without one is in use: after a download, at the server's start, or at the first search
 * after the admin command installed one. Until it is built, a search finds nothing; once built, it
 * stays across restarts until a new map file replaces its own.
 */
export class MapFileAddressIndex implements MapFileAddressSearch {
  readonly #store: Pick<MapFileStore, "current" | "pathOf">;
  readonly #log: AddressIndexLog;
  readonly #walk: (path: string) => AsyncIterable<WalkedTile>;
  /** The map file whose index is being built. */
  #building: string | undefined;
  #open: { readonly mapFileName: string; readonly db: BetterSqlite3.Database } | undefined;
  /** A map file whose index failed: not tried again until another map file is in use. */
  #failed: string | undefined;

  constructor(
    store: Pick<MapFileStore, "current" | "pathOf">,
    options: {
      readonly log: AddressIndexLog;
      readonly walk?: (path: string) => AsyncIterable<WalkedTile>;
    },
  ) {
    this.#store = store;
    this.#log = options.log;
    this.#walk = options.walk ?? tilesAtHighestZoom;
  }

  async search(query: AddressQuery): Promise<readonly FoundAddress[] | undefined> {
    const record = this.#store.current();
    if (record === undefined) return undefined;
    this.refresh();
    const db = this.#reader(record.fileName);
    if (db === undefined) return [];
    return bestMatches(searchAddressIndex(db, query.words), query.words, query.limit);
  }

  /**
   * Starts building the index of the map file in use when it has none and none is being built;
   * answers at once. A build of a map file replaced meanwhile stops, and the new one's follows.
   */
  refresh(): void {
    const record = this.#store.current();
    if (record === undefined || this.#building !== undefined) return;
    if (record.fileName === this.#failed || existsSync(this.#indexPath(record.fileName))) return;
    const mapFileName = record.fileName;
    this.#building = mapFileName;
    void this.#build(mapFileName)
      .catch(async (error: unknown) => {
        this.#failed = mapFileName;
        this.#log.warn({ err: error }, "The map file's address index can't be built");
        await rm(`${this.#indexPath(mapFileName)}${BUILDING_SUFFIX}`, { force: true }).catch(
          () => undefined,
        );
      })
      .finally(() => {
        this.#building = undefined;
        if (this.#store.current()?.fileName !== mapFileName) this.refresh();
      });
  }

  async #build(mapFileName: string): Promise<void> {
    const target = this.#indexPath(mapFileName);
    const part = `${target}${BUILDING_SUFFIX}`;
    await rm(part, { force: true });
    this.#log.info({ mapFile: mapFileName }, "Building the map file's address index");
    const db = new BetterSqlite3(part);
    let outcome: "built" | "stopped";
    try {
      // Thrown away when the build stops, so nothing need survive a crash halfway.
      db.pragma("journal_mode = OFF");
      db.pragma("synchronous = OFF");
      createAddressIndex(db);
      let tiles = 0;
      outcome = await buildAddressIndex(db, () => this.#walk(this.#store.pathOf(mapFileName)), {
        stop: () =>
          ++tiles % CHECK_EVERY_TILES === 0 && this.#store.current()?.fileName !== mapFileName,
      });
    } finally {
      db.close();
    }
    if (outcome === "stopped" || this.#store.current()?.fileName !== mapFileName) {
      await rm(part, { force: true });
      return;
    }
    await rename(part, target);
    this.#deleteOtherIndexes(mapFileName);
    this.#log.info({ mapFile: mapFileName }, "The map file's address index is built");
  }

  /** The index of the map file in use, opened once; undefined until it is built. */
  #reader(mapFileName: string): BetterSqlite3.Database | undefined {
    if (this.#open?.mapFileName === mapFileName) return this.#open.db;
    const path = this.#indexPath(mapFileName);
    if (!existsSync(path)) return undefined;
    this.#open?.db.close();
    this.#open = {
      mapFileName,
      db: new BetterSqlite3(path, { readonly: true, fileMustExist: true }),
    };
    return this.#open.db;
  }

  /** The indexes of the map files before: their map files are gone. */
  #deleteOtherIndexes(mapFileName: string): void {
    const keep = addressIndexFileName(mapFileName);
    const folder = dirname(this.#indexPath(mapFileName));
    for (const name of readdirSync(folder)) {
      if (name.endsWith(ADDRESS_INDEX_SUFFIX) && name !== keep) {
        if (
          this.#open?.mapFileName !== undefined &&
          name === addressIndexFileName(this.#open.mapFileName)
        ) {
          this.#open.db.close();
          this.#open = undefined;
        }
        rmSync(join(folder, name), { force: true });
      }
    }
  }

  #indexPath(mapFileName: string): string {
    return this.#store.pathOf(addressIndexFileName(mapFileName));
  }
}
