import { existsSync } from "node:fs";
import { FileMapDownloadLock } from "./adapters/maps/map-download-lock.ts";
import { MapFileStore } from "./adapters/maps/map-file-store.ts";
import { HttpMapBuildCatalog } from "./adapters/pmtiles/http-map-build-catalog.ts";
import { mapUserAgent } from "./adapters/pmtiles/http-range-source.ts";
import { PmtilesMapExtractor } from "./adapters/pmtiles/pmtiles-extractor.ts";
import { MapDownloads, type MapDownloadLog } from "./application/map-downloads.ts";
import type { Clock } from "./ports/clock.ts";
import type {
  MapBuildCatalog,
  MapDiskSpace,
  MapExtractor,
  MapFileReload,
} from "./ports/map-file.ts";

/** Where map files are cut from: the build catalog and the extractor. */
export interface MapSources {
  readonly catalog: MapBuildCatalog;
  readonly extractor: MapExtractor;
}

export interface MapFileWiringOptions {
  /** `<data>/maps/`. */
  readonly mapsFolder: string;
  readonly diskSpace: MapDiskSpace;
  readonly clock: Clock;
  readonly log: MapDownloadLog;
  /** Protomaps' builds, or the copy `LOCATION_MAP_SOURCE` names, by default; tests pass fakes. */
  readonly sources: MapSources;
  /** The tile reader of the process, told of a new map file; the admin command has none. */
  readonly reload?: MapFileReload;
}

/** The map file's store and its downloads, the same for the server and the admin command. */
export interface MapFileWiring {
  readonly store: MapFileStore;
  readonly downloads: MapDownloads;
}

/**
 * The builds and the extractor that reach the internet, named by the running release in their
 * User-Agent: Protomaps' newest fitting build, or the one build at `mapBuildSource`
 * (`LOCATION_MAP_SOURCE`), the project's or the family's own copy.
 */
export function internetMapSources(options: {
  readonly release: string;
  readonly mapBuildSource?: string | undefined;
}): MapSources {
  return {
    catalog: new HttpMapBuildCatalog({
      userAgent: mapUserAgent(options.release),
      ...(options.mapBuildSource === undefined ? {} : { overrideUrl: options.mapBuildSource }),
    }),
    extractor: new PmtilesMapExtractor({ version: options.release }),
  };
}

/** Builds the map file's store and downloads on `<data>/maps/`. */
export function wireMapFile(options: MapFileWiringOptions): MapFileWiring {
  const store = new MapFileStore(options.mapsFolder);
  const lock = new FileMapDownloadLock(options.mapsFolder);
  const downloads = new MapDownloads({
    catalog: options.sources.catalog,
    extractor: options.sources.extractor,
    files: store,
    ...(options.reload === undefined ? {} : { reload: options.reload }),
    diskSpace: options.diskSpace,
    lock,
    clock: options.clock,
    log: options.log,
  });
  return { store, downloads };
}

/**
 * Deletes what a stopped download or install left in the maps folder, at the server's start; not
 * while the admin command's download runs, whose file it would take for a stale one.
 */
export function sweepMapsFolder(mapsFolder: string, store: Pick<MapFileStore, "sweep">): void {
  if (!existsSync(mapsFolder)) return;
  const lock = new FileMapDownloadLock(mapsFolder).take();
  if (lock === undefined) return;
  try {
    store.sweep();
  } finally {
    lock.release();
  }
}
