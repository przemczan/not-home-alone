import type { LookupFunction } from "node:net";
import type { ResolvedAddresses } from "./public-address.ts";

/**
 * A connection's `lookup` that answers the addresses resolved and checked before, whatever the host
 * name resolves to by then: every one, so a connection falls back to the next as it would after a
 * lookup of its own.
 */
export function pinnedLookup(addresses: ResolvedAddresses): LookupFunction {
  return (_hostname, options, callback) => {
    if (options.all === true) {
      callback(null, [...addresses]);
    } else {
      callback(null, addresses[0].address, addresses[0].family);
    }
  };
}
