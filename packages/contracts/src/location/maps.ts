import { z } from "zod";
import { binary, defineRoute, noContent } from "../route.ts";
import { LOCATION_MODULE_KEY } from "./routes.ts";

/** How many days of positions a family may keep (docs/location/data.md#history); 0 keeps the newest only. */
export const historyDayChoices = [0, 1, 7, 14, 30] as const;
export type HistoryDays = (typeof historyDayChoices)[number];

/**
 * How detailed a region of the map file is (docs/location/maps.md#the-map-file): `zoom-12` stops
 * at zoom 12, small streets missing up close; `full` takes every zoom the build has.
 */
export const mapDetails = ["zoom-12", "full"] as const;
export type MapDetail = (typeof mapDetails)[number];

const longitudeSchema = z.number().min(-180).max(180);
const detailSchema = z
  .enum(mapDetails)
  .describe("How detailed the region is: `zoom-12` or `full`.");
const latitudeSchema = z.number().min(-85.05112878).max(85.05112878);

export const mapBoxSchema = z
  .strictObject({
    kind: z.literal("box").describe("A box."),
    west: longitudeSchema.describe("The box's western edge, in degrees."),
    south: latitudeSchema.describe("The box's southern edge, in degrees."),
    east: longitudeSchema.describe(
      "The box's eastern edge, in degrees; less than `west` across the antimeridian.",
    ),
    north: latitudeSchema.describe("The box's northern edge, in degrees, above `south`."),
    detail: detailSchema,
  })
  .refine((box) => box.north > box.south, { message: "north must be above south" })
  .describe("A city or area drawn as a box.");

export const mapCountrySchema = z
  .strictObject({
    kind: z.literal("country").describe("A country."),
    code: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .describe("The country's ISO 3166-1 alpha-2 code, such as PL."),
    detail: detailSchema,
  })
  .describe(
    "A country, its mainland parts cut as boxes, so a little of the neighbours comes along.",
  );

export const mapRegionSchema = z
  .discriminatedUnion("kind", [mapBoxSchema, mapCountrySchema])
  .describe("The region the map file shows in detail.");
export type MapRegion = z.infer<typeof mapRegionSchema>;

export const mapAreaSchema = z
  .strictObject({
    region: mapRegionSchema.nullable().describe("The region in detail; null for the world alone."),
    world: z.boolean().describe("Whether the world at zoom 0–8 is added for context."),
  })
  .refine((area) => area.region !== null || area.world, {
    message: "pick a region, the world, or both",
  })
  .describe("The area an admin picks for the map file (docs/location/maps.md#the-map-file).");
export type MapArea = z.infer<typeof mapAreaSchema>;

/** The hosted maps an admin may switch the web and the app to (docs/location/maps.md#a-hosted-map). */
export const hostedMapProviders = ["openfreemap", "maptiler", "stadia"] as const;
export type HostedMapProvider = (typeof hostedMapProviders)[number];

export const hostedMapSchema = z
  .strictObject({
    provider: z
      .enum(hostedMapProviders)
      .nullable()
      .describe("The hosted map the web and both apps use; null for the family's map file."),
    apiKey: z
      .string()
      .min(1)
      .max(200)
      .nullable()
      .describe(
        "The family's own key, for MapTiler and Stadia Maps; null for OpenFreeMap or none.",
      ),
    googleMapsInPlayApp: z
      .boolean()
      .describe(
        "Whether the Play build's app shows Google Maps; the web and the F-Droid app keep the map above.",
      ),
  })
  .refine(
    (hosted) =>
      hosted.provider === "maptiler" || hosted.provider === "stadia"
        ? hosted.apiKey !== null
        : hosted.apiKey === null,
    { message: "MapTiler and Stadia Maps need a key; the others take none" },
  )
  .describe(
    "Whether the map comes from a hosted provider, which then sees the areas members look at.",
  );
export type HostedMap = z.infer<typeof hostedMapSchema>;

export const mapFileSchema = z
  .strictObject({
    area: mapAreaSchema,
    buildDate: z.iso.date().describe("The day of the Protomaps build it was cut from."),
    sourceUrl: z.url().describe("Where the build was read from."),
    bytes: z.number().int().nonnegative().describe("The file's size."),
    downloadedAt: z.iso.datetime().describe("When the download finished."),
  })
  .describe("The family's map file on the server.");
export type MapFile = z.infer<typeof mapFileSchema>;

export const mapDownloadSchema = z
  .discriminatedUnion("state", [
    z.strictObject({
      state: z.literal("running").describe("The download runs."),
      area: mapAreaSchema,
      bytesDone: z.number().int().nonnegative().describe("The bytes written so far."),
      bytesTotal: z.number().int().nonnegative().describe("The map file's whole size."),
      startedAt: z.iso.datetime().describe("When the download started."),
    }),
    z.strictObject({
      state: z.literal("failed").describe("The download stopped before its end."),
      area: mapAreaSchema,
      reason: z
        .enum(["not-enough-space", "source-unavailable", "source-changed", "check-failed"])
        .describe("Why it stopped; the map file before it, if any, keeps serving."),
      failedAt: z.iso.datetime().describe("When it stopped."),
    }),
  ])
  .describe("The newest map download that hasn't finished well; none once it has.");
export type MapDownload = z.infer<typeof mapDownloadSchema>;

export const locationSettingsSchema = z
  .strictObject({
    historyDays: z
      .union(historyDayChoices.map((days) => z.literal(days)))
      .describe("How many days of positions are kept; 0 keeps the newest only."),
    mapFile: mapFileSchema.nullable().describe("The map file; null until one is downloaded."),
    hostedMap: hostedMapSchema,
    download: mapDownloadSchema
      .nullable()
      .describe(
        "The download running or failed lately; null when none, or once one finished well.",
      ),
  })
  .describe("The family's Location settings, an admin's (docs/location/api.md#routes).");
export type LocationSettings = z.infer<typeof locationSettingsSchema>;

export const changeLocationSettingsSchema = z
  .strictObject({
    historyDays: locationSettingsSchema.shape.historyDays,
    hostedMap: hostedMapSchema,
  })
  .describe("The settings an admin changes.");
export type ChangeLocationSettings = z.infer<typeof changeLocationSettingsSchema>;

export const mapSizeSchema = z
  .strictObject({
    bytes: z.number().int().nonnegative().describe("The map file's exact size for the area."),
    freeBytes: z.number().int().nonnegative().describe("The data volume's free space now."),
    reserveBytes: z
      .number()
      .int()
      .nonnegative()
      .describe("The upload reserve, which a download may not eat into."),
    buildDate: z.iso.date().describe("The day of the build it would be cut from."),
  })
  .describe("What the area's map file takes, shown before downloading.");
export type MapSize = z.infer<typeof mapSizeSchema>;

/** The map flavours the style comes in, matching the release's sprites. */
export const mapFlavors = ["light", "dark"] as const;
export type MapFlavor = (typeof mapFlavors)[number];

/** Where the map comes from for the caller's app. */
export const mapSources = ["map-file", ...hostedMapProviders] as const;
export type MapSource = (typeof mapSources)[number];

export const locationMapSchema = z
  .strictObject({
    source: z
      .enum(mapSources)
      .describe("Where the map comes from: the family's map file, or the hosted map chosen."),
    ready: z
      .boolean()
      .describe("Whether there is a map to draw; false while the family has no map file."),
    attribution: z.string().describe("The attribution to show, as HTML with links."),
    style: z
      .union([
        z.strictObject({ url: z.url().describe("A hosted provider's style document.") }),
        z.strictObject({
          document: z
            .record(z.string(), z.unknown())
            .describe(
              "A MapLibre style document for the family's map file, its URLs on this server.",
            ),
        }),
      ])
      .nullable()
      .describe("The style the apps load; null while not ready."),
    googleMapsInPlayApp: z
      .boolean()
      .describe("Whether the Play build's app shows Google Maps instead."),
  })
  .describe("The map the web and the apps draw (docs/location/maps.md).");
export type LocationMap = z.infer<typeof locationMapSchema>;

const mapAreaBodySchema = z.strictObject({ area: mapAreaSchema }).describe("The area picked.");

/** The map's source: its tiles and its style (docs/location/api.md#routes). */
export const locationMapRoutes = {
  getLocationTile: defineRoute({
    method: "get",
    path: "/api/v1/location/tiles/:z/:x/:y",
    operationId: "getLocationTile",
    description:
      "Gives one vector tile of the family's map file, gzip-encoded as stored, with private caching headers. 204 where the file has none; `no-map-file` until there is one.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: {
      params: z.strictObject({
        z: z.coerce.number().int().min(0).max(30).describe("The zoom."),
        x: z.coerce.number().int().min(0).describe("The column."),
        y: z.coerce.number().int().min(0).describe("The row."),
      }),
    },
    responses: {
      200: binary({ mediaType: "application/vnd.mapbox-vector-tile", description: "The tile." }),
      204: noContent("The map file has no tile here."),
    },
  }),
  getLocationMap: defineRoute({
    method: "get",
    path: "/api/v1/location/map",
    operationId: "getLocationMap",
    description:
      "Gives the map the caller's app draws: its source, whether it is ready, its attribution and its style, labels in the language asked.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: {
      query: z
        .strictObject({
          flavor: z.enum(mapFlavors).default("light").describe("Light or dark."),
          lang: z
            .string()
            .regex(/^[a-z]{2}$/)
            .default("en")
            .describe("The labels' language, such as pl."),
        })
        .describe("How the style looks."),
    },
    responses: { 200: locationMapSchema },
  }),
} as const;

/** The family's Location settings and the map download, an admin's (docs/location/api.md#routes). */
export const locationSettingsRoutes = {
  getLocationSettings: defineRoute({
    method: "get",
    path: "/api/v1/location/settings",
    operationId: "getLocationSettings",
    description:
      "Gives the family's Location settings: the history kept, the map file, a hosted map and a running or failed download. Admins only; anyone else is `forbidden`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    responses: { 200: locationSettingsSchema },
  }),
  changeLocationSettings: defineRoute({
    method: "put",
    path: "/api/v1/location/settings",
    operationId: "changeLocationSettings",
    description:
      "Changes the history kept and the hosted map. Switching to a hosted map adds its origins to the web's Content Security Policy. Admins only; anyone else is `forbidden`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { body: changeLocationSettingsSchema },
    responses: { 200: locationSettingsSchema.describe("The settings now.") },
  }),
  measureLocationMap: defineRoute({
    method: "post",
    path: "/api/v1/location/map/size",
    operationId: "measureLocationMap",
    description:
      "Measures the map file an area takes, from the newest fitting build, with the free space and the upload reserve, to show before downloading. Admins only; anyone else is `forbidden`. No fitting build, or the source can't be reached, is `map-source-unavailable`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { body: mapAreaBodySchema },
    responses: { 200: mapSizeSchema },
  }),
  downloadLocationMap: defineRoute({
    method: "post",
    path: "/api/v1/location/map/download",
    operationId: "downloadLocationMap",
    description:
      "Starts downloading the area's map file; `download` in the settings shows its progress, and the old file keeps serving until the new one is whole and checked. Admins only; anyone else is `forbidden`. One leaving less free space than the upload reserve is `not-enough-space`; one while another runs, `map-download-running`.",
    module: LOCATION_MODULE_KEY,
    access: "view",
    request: { body: mapAreaBodySchema },
    responses: { 202: noContent("The download started.") },
  }),
} as const;
