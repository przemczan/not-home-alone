import type { ModuleFactory } from "../../platform/modules/index.ts";
import { createLocationModule } from "./location.module.ts";

/** Location, as the platform builds it from its ports (src/modules.ts lists it). */
export const locationModule: ModuleFactory = createLocationModule;

// The map file's downloads, for the admin command, which runs them in its own process
// (docs/location/maps.md#the-map-file).
export { internetMapSources, wireMapFile, type MapSources } from "./map-file-wiring.ts";
export type { MapDownloads, MapSize } from "./application/map-downloads.ts";
export type { MapArea, MapRegion } from "./domain/map-area.ts";
export type { InstalledMapFile } from "./ports/map-file.ts";
export {
  InvalidMapArea,
  MapCheckFailed,
  MapDownloadRunning,
  MapSourceChanged,
  MapSourceUnavailable,
  NotEnoughSpace,
} from "./domain/errors.ts";
