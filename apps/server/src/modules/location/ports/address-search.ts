import type { FoundAddress } from "../domain/address-search.ts";

/** Where address search runs (docs/location/places.md#address-search). */

/** The words typed, the language of the names wanted, and how many results at most. */
export interface AddressQuery {
  readonly words: string;
  /** Two letters, such as `pl`; a source without names in it gives its own. */
  readonly lang: string;
  readonly limit: number;
}

/**
 * The name index the server builds from the family's map file: nothing leaves the server. While
 * the index is being built it answers what it has, which may be nothing.
 */
export interface MapFileAddressSearch {
  /** Undefined while there is no map file. */
  search(query: AddressQuery): Promise<readonly FoundAddress[] | undefined>;
}

/**
 * A hosted map's own search, on the family's key. It is sent the words alone, never a position.
 * Throws AddressSearchUnavailable when it can't be reached or refuses.
 */
export interface HostedAddressSearch {
  search(query: AddressQuery, apiKey: string): Promise<readonly FoundAddress[]>;
}
