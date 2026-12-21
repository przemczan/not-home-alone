import { describe, expect, it } from "vitest";
import type { FoundAddress } from "../domain/address-search.ts";
import type { HostedMap, HostedMapProvider } from "../domain/hosted-maps.ts";
import type { AddressQuery, HostedAddressSearch } from "../ports/address-search.ts";
import type { Actor } from "./actor.ts";
import { SearchAddresses } from "./address-search.ts";

const actor: Actor = { familyId: "family", memberId: "ola", role: "child", sharedDevice: false };
const request = { q: "Puławska", lang: "pl" };

function result(name: string): FoundAddress {
  return { name, area: null, kind: "street", latitude: 52.2, longitude: 21 };
}

/** A hosted search answering with its own name, recording the key it was given. */
function hosted(name: string, keys: string[]): HostedAddressSearch {
  return {
    search: (_query: AddressQuery, apiKey: string) => {
      keys.push(apiKey);
      return Promise.resolve([result(name)]);
    },
  };
}

function searching(provider: HostedMapProvider | null, mapFile: boolean) {
  const keys: string[] = [];
  const hostedMap: HostedMap = {
    provider,
    apiKey: provider === "maptiler" || provider === "stadia" ? "family-key" : null,
    // The Play app's Google Maps changes nothing.
    googleMapsInPlayApp: true,
  };
  const search = new SearchAddresses({
    settings: { hostedMap: () => hostedMap },
    mapFile: { search: () => Promise.resolve(mapFile ? [result("map file")] : undefined) },
    hosted: { maptiler: hosted("maptiler", keys), stadia: hosted("stadia", keys) },
  });
  return { keys, answer: () => search.execute(actor, request) };
}

describe("SearchAddresses", () => {
  it("searches the map file by default, and nowhere without one", async () => {
    expect(await searching(null, true).answer()).toEqual({
      source: "map-file",
      results: [result("map file")],
    });
    expect(await searching(null, false).answer()).toEqual({ source: null, results: [] });
  });

  it("searches with MapTiler or Stadia Maps on the family's key when an admin chose them", async () => {
    const maptiler = searching("maptiler", true);
    const stadia = searching("stadia", true);

    expect(await maptiler.answer()).toEqual({ source: "maptiler", results: [result("maptiler")] });
    expect(await stadia.answer()).toEqual({ source: "stadia", results: [result("stadia")] });
    expect([...maptiler.keys, ...stadia.keys]).toEqual(["family-key", "family-key"]);
  });

  it("searches the map file with OpenFreeMap, which has no search, and nowhere without one", async () => {
    expect((await searching("openfreemap", true).answer()).source).toBe("map-file");
    expect(await searching("openfreemap", false).answer()).toEqual({ source: null, results: [] });
  });
});
