import { NoMapFile } from "../domain/errors.ts";
import {
  hostedMaps,
  MAP_FILE_ATTRIBUTION,
  type HostedMapProvider,
  type MapFlavor,
} from "../domain/hosted-maps.ts";
import type { MapFileStyles, MapFileZooms, MapTiles, StoredTile } from "../ports/map-file.ts";
import type { LocationSettingsRepository } from "../ports/position-repository.ts";
import type { Actor } from "./actor.ts";

/** The map the caller's app draws: where it comes from, and the style to load. */
export interface MapToDraw {
  readonly source: "map-file" | HostedMapProvider;
  /** False while the family has no map file. */
  readonly ready: boolean;
  /** As HTML with links. */
  readonly attribution: string;
  /** A hosted provider's style document by URL, or the map file's whole; null while not ready. */
  readonly style:
    { readonly url: string } | { readonly document: Readonly<Record<string, unknown>> } | null;
  readonly googleMapsInPlayApp: boolean;
}

/**
 * The map the caller's app draws (docs/location/maps.md, docs/location/api.md#routes): the
 * family's map file, styled with URLs on this server, or the hosted map an admin switched to.
 * Every member with view gets it; the Play build's app reads `googleMapsInPlayApp` itself.
 */
export class GetLocationMap {
  readonly #settings: Pick<LocationSettingsRepository, "hostedMap">;
  readonly #zooms: MapFileZooms;
  readonly #styles: MapFileStyles;

  constructor(dependencies: {
    readonly settings: Pick<LocationSettingsRepository, "hostedMap">;
    readonly zooms: MapFileZooms;
    readonly styles: MapFileStyles;
  }) {
    this.#settings = dependencies.settings;
    this.#zooms = dependencies.zooms;
    this.#styles = dependencies.styles;
  }

  async execute(
    actor: Actor,
    look: { readonly flavor: MapFlavor; readonly lang: string },
  ): Promise<MapToDraw> {
    const hosted = this.#settings.hostedMap(actor.familyId);
    const { googleMapsInPlayApp } = hosted;
    if (hosted.provider !== null) {
      const terms = hostedMaps[hosted.provider];
      return {
        source: hosted.provider,
        ready: true,
        attribution: terms.attribution,
        style: { url: terms.styleUrl(look.flavor, hosted.apiKey) },
        googleMapsInPlayApp,
      };
    }
    const zooms = await this.#mapFileZooms();
    return {
      source: "map-file",
      ready: zooms !== undefined,
      attribution: MAP_FILE_ATTRIBUTION,
      style:
        zooms === undefined
          ? null
          : {
              document: this.#styles.document({
                ...look,
                ...zooms,
                attribution: MAP_FILE_ATTRIBUTION,
              }),
            },
      googleMapsInPlayApp,
    };
  }

  /** A record naming a file that's gone is no map file either: the admin downloads again. */
  async #mapFileZooms(): Promise<{ minZoom: number; maxZoom: number } | undefined> {
    try {
      return await this.#zooms.zooms();
    } catch (error) {
      if (error instanceof NoMapFile) return undefined;
      throw error;
    }
  }
}

/**
 * One tile of the family's map file, as stored, for every member with view: the tiles are public
 * map data, while the route's sign-in keeps the areas members look at on the server.
 */
export class GetLocationTile {
  readonly #tiles: MapTiles;

  constructor(dependencies: { readonly tiles: MapTiles }) {
    this.#tiles = dependencies.tiles;
  }

  /** Throws NoMapFile while there is none; undefined where the file has no tile. */
  async execute(
    _actor: Actor,
    at: { readonly z: number; readonly x: number; readonly y: number },
  ): Promise<StoredTile | undefined> {
    return this.#tiles.tile(at.z, at.x, at.y);
  }
}
