import type { MapFlavor } from "../domain/hosted-maps.ts";
import type { MapArea, TileBox } from "../domain/map-area.ts";

/**
 * The family's map file (docs/location/maps.md#the-map-file): the Protomaps builds it is cut from,
 * the extractor that cuts and writes it, and the reader that serves its tiles.
 */

export type { TileBox };

/** One Protomaps basemap build, a world PMTiles archive read by HTTP range requests. */
export interface MapBuild {
  readonly url: string;
  /** The build's day, `YYYY-MM-DD`. */
  readonly buildDate: string;
}

/** Where the builds come from: the newest one whose tileset schema fits the release's style. */
export interface MapBuildCatalog {
  /** Throws MapSourceUnavailable when no build fits or the catalog can't be reached. */
  newest(): Promise<MapBuild>;
}

/**
 * The whole layout of a cut file, worked out from the build's directories before any tile is
 * fetched: its exact size, and everything needed to write it straight through.
 */
export interface MapExtractPlan {
  readonly build: MapBuild;
  readonly bytes: number;
}

export interface MapExtractor {
  /** Reads the build's directories for the boxes; throws MapSourceUnavailable. */
  plan(build: MapBuild, boxes: readonly TileBox[]): Promise<MapExtractPlan>;
  /**
   * Writes the planned file whole at `path`, which must not exist, and checks it; on any failure it
   * leaves nothing at `path`. Throws MapSourceUnavailable, MapSourceChanged or MapCheckFailed.
   */
  write(plan: MapExtractPlan, path: string, onProgress: (bytesDone: number) => void): Promise<void>;
}

/** One tile of the map file, its bytes as stored. */
export interface StoredTile {
  readonly bytes: Uint8Array;
  readonly compression: "none" | "gzip";
}

/** Reads the family's map file now; the file may be swapped for a new one at any time. */
export interface MapTiles {
  /** Undefined while there is no map file. */
  maxZoom(): Promise<number | undefined>;
  /** Throws NoMapFile while there is none; undefined where the file has no tile. */
  tile(z: number, x: number, y: number): Promise<StoredTile | undefined>;
}

/** The zooms the map file has tiles at, which the style's source announces to MapLibre. */
export interface MapFileZooms {
  /** Undefined while there is no map file. */
  zooms(): Promise<{ readonly minZoom: number; readonly maxZoom: number } | undefined>;
}

/** What the map file's style is drawn with: the flavour, the labels' language and the file's zooms. */
export interface MapFileStyleRequest {
  readonly flavor: MapFlavor;
  readonly lang: string;
  readonly minZoom: number;
  readonly maxZoom: number;
  readonly attribution: string;
}

/** Builds the MapLibre style document for the map file, its URLs on this server. */
export interface MapFileStyles {
  document(request: MapFileStyleRequest): Readonly<Record<string, unknown>>;
}

/** The family's map file as `map.json` records it, the name of its `.pmtiles` file aside. */
export interface InstalledMapFile {
  readonly area: MapArea;
  /** The day of the Protomaps build it was cut from, `YYYY-MM-DD`. */
  readonly buildDate: string;
  /** Where the build was read from. */
  readonly sourceUrl: string;
  readonly bytes: number;
  /** When the download finished, as an ISO timestamp. */
  readonly downloadedAt: string;
}

/**
 * Where the map file is kept, `<data>/maps/`: a new file is written beside the one serving, and
 * installing it switches to it at once, deleting the one before.
 */
export interface MapFileShelf {
  /** The map file in use; undefined before the first download. */
  current(): InstalledMapFile | undefined;
  /** A fresh path for a new map file, which doesn't exist. */
  newFilePath(): string;
  /**
   * Makes the file named, written at {@link newFilePath}'s path, the one in use; a failure before
   * the switch deletes that file and leaves the one before in use.
   */
  install(file: InstalledMapFile & { readonly fileName: string }): Promise<void>;
}

/** The reader of the map file in this process, told when a new file is installed. */
export interface MapFileReload {
  reload(): void;
}

/**
 * The lock one map download runs under, across the server and the admin command, two processes
 * writing into one folder (docs/location/maps.md#the-map-file).
 */
export interface MapDownloadLock {
  /** Takes the lock; undefined while another download, in this process or another, holds it. */
  take(): HeldMapDownloadLock | undefined;
}

export interface HeldMapDownloadLock {
  /** A second call does nothing. */
  release(): void;
}

/**
 * The data volume the map file shares with the stored files and the backups: its free space, the
 * upload reserve a download may not eat into
 * (docs/chat/decisions/0003-file-size-and-free-space-reserve.md), and the free space alert
 * (docs/installation/decisions/0017-free-space-alert.md), checked once a map file is installed.
 */
export interface MapDiskSpace {
  freeBytes(): Promise<number>;
  reserveBytes(): number;
  checkFreeSpace(): Promise<void>;
}
