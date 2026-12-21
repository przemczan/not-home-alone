import { areaOf, kindOfNamedPlace, type FoundAddress } from "../../domain/address-search.ts";
import type { AddressQuery, HostedAddressSearch } from "../../ports/address-search.ts";
import {
  featuresOf,
  getJson,
  isRecord,
  positionOf,
  textOf,
  type HostedGeocodingOptions,
} from "./hosted-geocoding.ts";

/** MapTiler's Geocoding API (https://docs.maptiler.com/cloud/api/geocoding/). */
const SEARCH_URL = "https://api.maptiler.com/geocoding/";
/** The most results MapTiler gives one forward search. */
const LIMIT_MAX = 10;
const DISTRICT_TYPES = ["neighbourhood", "municipal_district", "locality"];
const TOWN_TYPES = ["municipality", "joint_municipality"];

/**
 * Address search with MapTiler, on the family's key, when an admin chose its map. It is sent the
 * words, the language and the limit alone: no `proximity`, no `bbox`, so no position.
 */
export class MapTilerAddressSearch implements HostedAddressSearch {
  readonly #options: HostedGeocodingOptions;

  constructor(options: HostedGeocodingOptions) {
    this.#options = options;
  }

  async search(query: AddressQuery, apiKey: string): Promise<readonly FoundAddress[]> {
    const url = new URL(`${SEARCH_URL}${encodeURIComponent(query.words)}.json`);
    url.searchParams.set("key", apiKey);
    url.searchParams.set("language", query.lang);
    url.searchParams.set("limit", String(Math.min(query.limit, LIMIT_MAX)));
    url.searchParams.set("autocomplete", "true");
    const body = await getJson("MapTiler", url, this.#options);
    return featuresOf(body).flatMap((feature) => {
      const found = foundOf(feature);
      return found === undefined ? [] : [found];
    });
  }
}

function foundOf(feature: Readonly<Record<string, unknown>>): FoundAddress | undefined {
  const text = textOf(feature["text"]);
  const position =
    positionOf(feature["center"]) ??
    (isRecord(feature["geometry"]) ? positionOf(feature["geometry"]["coordinates"]) : undefined);
  if (text === undefined || position === undefined) return undefined;
  const types = Array.isArray(feature["place_type"]) ? feature["place_type"] : [];
  const houseNumber = textOf(feature["address"]);
  const kind: FoundAddress["kind"] = types.includes("address")
    ? "address"
    : types.includes("road")
      ? "street"
      : types.includes("poi")
        ? kindOfNamedPlace(categoriesOf(feature["properties"]))
        : "area";
  const name = kind === "address" && houseNumber !== undefined ? `${text} ${houseNumber}` : text;
  return {
    name,
    area: areaOf([contextText(feature, DISTRICT_TYPES), contextText(feature, TOWN_TYPES)], name),
    kind,
    ...position,
  };
}

/** A POI's categories, such as `school`; none when it has none. */
function categoriesOf(properties: unknown): readonly string[] {
  if (!isRecord(properties)) return [];
  const categories = properties["categories"];
  return Array.isArray(categories)
    ? categories.filter((each): each is string => typeof each === "string")
    : [];
}

/** The text of the feature's first context entry of one of the types, by its id's prefix. */
function contextText(
  feature: Readonly<Record<string, unknown>>,
  types: readonly string[],
): string | undefined {
  const context = Array.isArray(feature["context"]) ? feature["context"].filter(isRecord) : [];
  for (const type of types) {
    const entry = context.find((each) => textOf(each["id"])?.startsWith(`${type}.`) === true);
    const text = textOf(entry?.["text"]);
    if (text !== undefined) return text;
  }
  return undefined;
}
