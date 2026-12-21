import { describe, expect, it } from "vitest";
import { AddressSearchUnavailable } from "../../domain/errors.ts";
import { MapTilerAddressSearch } from "./maptiler-address-search.ts";
import { StadiaAddressSearch } from "./stadia-address-search.ts";

const query = { words: "Puławska 12", lang: "pl", limit: 20 };

/** A fetch answering the body as JSON, recording the URLs asked for. */
function stubbedFetch(body: unknown, status = 200): { fetch: typeof fetch; urls: URL[] } {
  const urls: URL[] = [];
  return {
    urls,
    fetch: (input) => {
      urls.push(new URL(input instanceof Request ? input.url : input));
      return Promise.resolve(Response.json(body, { status }));
    },
  };
}

describe("MapTilerAddressSearch", () => {
  it("sends the words alone, no position, and maps the features to results", async () => {
    const { fetch, urls } = stubbedFetch({
      type: "FeatureCollection",
      features: [
        {
          text: "Puławska",
          address: "12",
          place_type: ["address"],
          center: [21.02, 52.2],
          context: [
            { id: "municipal_district.1", text: "Mokotów" },
            { id: "municipality.2", text: "Warszawa" },
          ],
        },
        {
          text: "Pływalnia Puławska",
          place_type: ["poi"],
          center: [21.03, 52.19],
          properties: { categories: ["swimming_pool"] },
          context: [{ id: "municipality.2", text: "Warszawa" }],
        },
      ],
    });

    const results = await new MapTilerAddressSearch({ userAgent: "test", fetch }).search(
      query,
      "family-key",
    );

    // Exactly these parameters: no proximity, bbox or other position.
    const [url] = urls;
    expect(url?.pathname).toBe("/geocoding/Pu%C5%82awska%2012.json");
    expect(Object.fromEntries(url?.searchParams ?? [])).toEqual({
      key: "family-key",
      language: "pl",
      limit: "10",
      autocomplete: "true",
    });
    expect(results).toEqual([
      {
        name: "Puławska 12",
        area: "Mokotów, Warszawa",
        kind: "address",
        latitude: 52.2,
        longitude: 21.02,
      },
      {
        name: "Pływalnia Puławska",
        area: "Warszawa",
        kind: "swimming-pool",
        latitude: 52.19,
        longitude: 21.03,
      },
    ]);
  });

  it("answers address-search-unavailable when MapTiler refuses", async () => {
    const { fetch } = stubbedFetch({ message: "Invalid key" }, 403);

    await expect(
      new MapTilerAddressSearch({ userAgent: "test", fetch }).search(query, "wrong"),
    ).rejects.toBeInstanceOf(AddressSearchUnavailable);
  });
});

describe("StadiaAddressSearch", () => {
  it("sends the words alone, no position, and maps the features to results", async () => {
    const { fetch, urls } = stubbedFetch({
      type: "FeatureCollection",
      features: [
        {
          geometry: { type: "Point", coordinates: [21.02, 52.2] },
          properties: {
            layer: "address",
            name: "Puławska 12",
            neighbourhood: "Mokotów",
            locality: "Warszawa",
          },
        },
        {
          geometry: { type: "Point", coordinates: [21.01, 52.23] },
          properties: { layer: "locality", name: "Warszawa", locality: "Warszawa" },
        },
      ],
    });

    const results = await new StadiaAddressSearch({ userAgent: "test", fetch }).search(
      query,
      "family-key",
    );

    // Exactly these parameters: no focus.point, boundary or other position.
    const [url] = urls;
    expect(url?.pathname).toBe("/geocoding/v1/autocomplete");
    expect(Object.fromEntries(url?.searchParams ?? [])).toEqual({
      text: "Puławska 12",
      lang: "pl",
      size: "20",
      api_key: "family-key",
    });
    expect(results).toEqual([
      {
        name: "Puławska 12",
        area: "Mokotów, Warszawa",
        kind: "address",
        latitude: 52.2,
        longitude: 21.02,
      },
      { name: "Warszawa", area: null, kind: "area", latitude: 52.23, longitude: 21.01 },
    ]);
  });
});
