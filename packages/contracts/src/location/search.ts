import { z } from "zod";
import { defineRoute } from "../route.ts";
import { LOCATION_MODULE_KEY } from "./routes.ts";

/** The fewest letters a search starts at (docs/location/places.md#address-search). */
export const ADDRESS_SEARCH_MIN_LENGTH = 3;
export const ADDRESS_SEARCH_MAX_LENGTH = 100;

/**
 * The most results one search gives. The phone orders them by distance and shows the nearest 8, so
 * the server gives more than that and never needs the caller's position.
 */
export const ADDRESS_SEARCH_MAX_RESULTS = 20;

/**
 * Where a search runs: the name index the server builds from the family's map file, or the hosted
 * map's own search, on the family's key.
 */
export const addressSearchSources = ["map-file", "maptiler", "stadia"] as const;
export type AddressSearchSource = (typeof addressSearchSources)[number];

/**
 * What a result is, which picks its icon and its words in the apps: an address point with a house
 * number, a street, an area (a town, a district or a neighbourhood), or a named place by its kind.
 */
export const addressResultKinds = [
  "address",
  "street",
  "area",
  "school",
  "nursery-school",
  "sport",
  "swimming-pool",
  "shop",
  "place",
] as const;
export type AddressResultKind = (typeof addressResultKinds)[number];

export const addressResultSchema = z
  .strictObject({
    name: z.string().describe("What the result is called: an address, a street or a place's name."),
    area: z
      .string()
      .nullable()
      .describe("Where it is, such as `Śródmieście, Warszawa`; null when unknown."),
    kind: z.enum(addressResultKinds).describe("What the result is."),
    latitude: z.number().min(-90).max(90).describe("Its latitude, in degrees."),
    longitude: z.number().min(-180).max(180).describe("Its longitude, in degrees."),
  })
  .describe("One address, street, area or named place found.");
export type AddressResult = z.infer<typeof addressResultSchema>;

export const addressSearchSchema = z
  .strictObject({
    source: z
      .enum(addressSearchSources)
      .nullable()
      .describe(
        "Where the search ran; null when there is nowhere to search, such as OpenFreeMap without a map file.",
      ),
    results: z
      .array(addressResultSchema)
      .max(ADDRESS_SEARCH_MAX_RESULTS)
      .describe("The best matches, best first; empty when nothing matches or source is null."),
  })
  .describe("What an address search found, and where it ran.");
export type AddressSearch = z.infer<typeof addressSearchSchema>;

/** Address search, for adding a place (docs/location/api.md#routes, › Places). */
export const locationSearchRoutes = {
  searchLocationAddresses: defineRoute({
    method: "get",
    path: "/api/v1/location/search",
    operationId: "searchLocationAddresses",
    description:
      "Searches addresses, streets, areas and named places for adding a place: on the family's map file by default, nothing leaving the server, or with the hosted map's own search, which then sees the words typed and never a position. Letters match with or without accents. A hosted search that can't be reached, or refuses the family's key, is `address-search-unavailable`.",
    module: LOCATION_MODULE_KEY,
    access: "edit",
    request: {
      query: z
        .strictObject({
          q: z
            .string()
            .trim()
            .min(ADDRESS_SEARCH_MIN_LENGTH)
            .max(ADDRESS_SEARCH_MAX_LENGTH)
            .describe("The words typed, 3 to 100 characters once trimmed."),
          lang: z
            .string()
            .regex(/^[a-z]{2}$/)
            .default("en")
            .describe("The language of the names given, such as pl, where the source has it."),
        })
        .describe("What to search for."),
    },
    responses: { 200: addressSearchSchema },
  }),
} as const;
