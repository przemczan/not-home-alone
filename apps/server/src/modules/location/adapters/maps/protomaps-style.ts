import { language_script_pairs, layers, namedFlavor } from "@protomaps/basemaps";
import type { MapFileStyleRequest, MapFileStyles } from "../../ports/map-file.ts";

/** The source the layers draw from, as `layers()` names it in each. */
const SOURCE = "protomaps";
/** The release's sprites (scripts/release/map-assets.ts): `sprites/v4/<flavour>`. */
const SPRITES_VERSION = "v4";
/** The labels' languages the basemap names; another one is drawn in English. */
const LANGUAGES: ReadonlySet<string> = new Set(language_script_pairs.map((pair) => pair.lang));

/**
 * The map file's style, from `@protomaps/basemaps` (docs/location/maps.md#the-map-file): its
 * tiles from the tile route and its fonts and sprites from `/map-assets/`, which ship with the
 * release, so the map loads nothing from outside the instance. The same document drives the web
 * and both apps; the apps send the session with the tile requests.
 */
export class ProtomapsStyles implements MapFileStyles {
  readonly #origin: string;

  /** `origin` is where members reach the instance, such as `https://family.example`. */
  constructor(origin: string) {
    this.#origin = origin;
  }

  document(request: MapFileStyleRequest): Readonly<Record<string, unknown>> {
    const lang = LANGUAGES.has(request.lang) ? request.lang : "en";
    return {
      version: 8,
      glyphs: `${this.#origin}/map-assets/fonts/{fontstack}/{range}.pbf`,
      sprite: `${this.#origin}/map-assets/sprites/${SPRITES_VERSION}/${request.flavor}`,
      sources: {
        [SOURCE]: {
          type: "vector",
          tiles: [`${this.#origin}/api/v1/location/tiles/{z}/{x}/{y}`],
          minzoom: request.minZoom,
          maxzoom: request.maxZoom,
          attribution: request.attribution,
        },
      },
      layers: layers(SOURCE, namedFlavor(request.flavor), { lang }),
    };
  }
}
