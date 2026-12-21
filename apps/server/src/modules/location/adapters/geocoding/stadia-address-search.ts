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

/** Stadia Maps' autocomplete, Pelias (https://docs.stadiamaps.com/geocoding-search-autocomplete/). */
const SEARCH_URL = "https://api.stadiamaps.com/geocoding/v1/autocomplete";

/**
 * Address search with Stadia Maps, on the family's key, when an admin chose its map. It is sent the
 * words, the language and the size alone: no `focus.point`, no `boundary.*`, so no position.
 */
export class StadiaAddressSearch implements HostedAddressSearch {
  readonly #options: HostedGeocodingOptions;

  constructor(options: HostedGeocodingOptions) {
    this.#options = options;
  }

  async search(query: AddressQuery, apiKey: string): Promise<readonly FoundAddress[]> {
    const url = new URL(SEARCH_URL);
    url.searchParams.set("text", query.words);
    url.searchParams.set("lang", query.lang);
    url.searchParams.set("size", String(query.limit));
    url.searchParams.set("api_key", apiKey);
    const body = await getJson("Stadia Maps", url, this.#options);
    return featuresOf(body).flatMap((feature) => {
      const found = foundOf(feature);
      return found === undefined ? [] : [found];
    });
  }
}

function foundOf(feature: Readonly<Record<string, unknown>>): FoundAddress | undefined {
  const properties = isRecord(feature["properties"]) ? feature["properties"] : {};
  const name = textOf(properties["name"]);
  const position = isRecord(feature["geometry"])
    ? positionOf(feature["geometry"]["coordinates"])
    : undefined;
  if (name === undefined || position === undefined) return undefined;
  const layer = textOf(properties["layer"]);
  const kind: FoundAddress["kind"] =
    layer === "address"
      ? "address"
      : layer === "street"
        ? "street"
        : layer === "venue"
          ? kindOfNamedPlace(categoriesOf(properties["category"]))
          : "area";
  const district = textOf(properties["neighbourhood"]) ?? textOf(properties["borough"]);
  const town = textOf(properties["locality"]) ?? textOf(properties["localadmin"]);
  return { name, area: areaOf([district, town], name), kind, ...position };
}

function categoriesOf(category: unknown): readonly string[] {
  return Array.isArray(category)
    ? category.filter((each): each is string => typeof each === "string")
    : [];
}
