import { ADDRESS_RESULTS_MAX, type FoundAddress } from "../domain/address-search.ts";
import { AddressSearchUnavailable } from "../domain/errors.ts";
import type { HostedMapProvider } from "../domain/hosted-maps.ts";
import type { HostedAddressSearch, MapFileAddressSearch } from "../ports/address-search.ts";
import type { LocationSettingsRepository } from "../ports/position-repository.ts";
import type { Actor } from "./actor.ts";

/** Where a search ran, as the contract names it; null when there is nowhere to search. */
export type AddressSearchSource = "map-file" | "maptiler" | "stadia" | null;

export interface AddressSearchAnswer {
  readonly source: AddressSearchSource;
  readonly results: readonly FoundAddress[];
}

/** The hosted maps that have a search of their own, on the same key as their map. */
type SearchingProvider = Exclude<HostedMapProvider, "openfreemap">;

/**
 * Searches addresses, streets, areas and named places for adding a place
 * (docs/location/places.md#address-search). With the family's map file, the server's own index of
 * its names, nothing leaving the server; with MapTiler or Stadia Maps an admin chose, that
 * provider's search on the family's key, sent the words alone. OpenFreeMap has no search, so its
 * family searches the map file when there is one. The Play app's Google Maps changes nothing here.
 * Nothing about a search is stored.
 */
export class SearchAddresses {
  readonly #settings: Pick<LocationSettingsRepository, "hostedMap">;
  readonly #mapFile: MapFileAddressSearch;
  readonly #hosted: Readonly<Record<SearchingProvider, HostedAddressSearch>>;

  constructor(dependencies: {
    readonly settings: Pick<LocationSettingsRepository, "hostedMap">;
    readonly mapFile: MapFileAddressSearch;
    readonly hosted: Readonly<Record<SearchingProvider, HostedAddressSearch>>;
  }) {
    this.#settings = dependencies.settings;
    this.#mapFile = dependencies.mapFile;
    this.#hosted = dependencies.hosted;
  }

  /** Throws AddressSearchUnavailable when the hosted search can't be reached or has no key. */
  async execute(
    actor: Actor,
    request: { readonly q: string; readonly lang: string },
  ): Promise<AddressSearchAnswer> {
    const query = { words: request.q, lang: request.lang, limit: ADDRESS_RESULTS_MAX };
    const { provider, apiKey } = this.#settings.hostedMap(actor.familyId);
    if (provider === "maptiler" || provider === "stadia") {
      if (apiKey === null) throw new AddressSearchUnavailable(`The ${provider} map has no key.`);
      const results = await this.#hosted[provider].search(query, apiKey);
      return { source: provider, results: results.slice(0, ADDRESS_RESULTS_MAX) };
    }
    const results = await this.#mapFile.search(query);
    return results === undefined
      ? { source: null, results: [] }
      : { source: "map-file", results: results.slice(0, ADDRESS_RESULTS_MAX) };
  }
}
