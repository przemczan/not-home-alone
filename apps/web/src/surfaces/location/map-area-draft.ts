import { mapAreaSchema, type MapArea, type MapDetail } from "@nothomealone/contracts";

/** What the area picker shows in detail: a box, a country, or nothing, for the world alone. */
export type RegionKind = "box" | "country" | "none";

/** The box's edges, as the picker names its fields. */
export const boxEdges = ["west", "south", "east", "north"] as const;
export type BoxEdge = (typeof boxEdges)[number];

/** The area picker's fields as typed. */
export interface MapAreaDraft {
  readonly kind: RegionKind;
  readonly box: Readonly<Record<BoxEdge, string>>;
  readonly code: string;
  readonly detail: MapDetail;
  readonly world: boolean;
}

/** Why a field refuses what was typed, the key of its message under `adminSettings.area.errors`. */
export type AreaProblem =
  | "notANumber"
  | "longitudeRange"
  | "latitudeRange"
  | "northBelowSouth"
  | "countryCode"
  | "nothingPicked";

/** Which field each problem shows on; `area` is the picker as a whole. */
export type AreaField = BoxEdge | "code" | "area";

/** The area the draft picks, or each field's problem. */
export type AreaCheck =
  | { readonly area: MapArea }
  | { readonly problems: Readonly<Partial<Record<AreaField, AreaProblem>>> };

/**
 * The detail a region starts at, as the admin command's: a box at full detail (about 100 MB), a
 * country at zoom 12, as full detail takes gigabytes (docs/location/maps.md#the-map-file).
 */
export function defaultDetail(kind: RegionKind): MapDetail {
  return kind === "country" ? "zoom-12" : "full";
}

const MAX_LONGITUDE = 180;
// Web Mercator's edge, as the contract bounds latitudes.
const MAX_LATITUDE = 85.05112878;

/** The picker's fields for an area, such as the map file's, so downloading it again is a click. */
export function draftOf(area: MapArea | undefined, language: string): MapAreaDraft {
  const region = area?.region ?? null;
  const degrees = new Intl.NumberFormat(language, { maximumFractionDigits: 6, useGrouping: false });
  const emptyBox = { west: "", south: "", east: "", north: "" };
  if (region === null) {
    return {
      kind: area === undefined ? "country" : "none",
      box: emptyBox,
      code: "",
      detail: "zoom-12",
      world: area?.world ?? false,
    };
  }
  return {
    kind: region.kind,
    box:
      region.kind === "box"
        ? {
            west: degrees.format(region.west),
            south: degrees.format(region.south),
            east: degrees.format(region.east),
            north: degrees.format(region.north),
          }
        : emptyBox,
    code: region.kind === "country" ? region.code : "",
    detail: region.detail,
    world: area?.world ?? false,
  };
}

const degreesPattern = /^[-−]?\d+(?:[.,]\d+)?$/;

/** Degrees as typed, with a decimal point or comma and a plain or typographic minus. */
function parseDegrees(text: string): number | undefined {
  const trimmed = text.trim();
  if (!degreesPattern.test(trimmed)) return undefined;
  return Number(trimmed.replace("−", "-").replace(",", "."));
}

/** The area the draft picks, checked as the contract checks it, or why each field refuses it. */
export function checkArea(draft: MapAreaDraft): AreaCheck {
  const problems: Partial<Record<AreaField, AreaProblem>> = {};
  let region: MapArea["region"] = null;
  if (draft.kind === "box") {
    const edges: Partial<Record<BoxEdge, number>> = {};
    for (const edge of boxEdges) {
      const value = parseDegrees(draft.box[edge]);
      const limit = edge === "west" || edge === "east" ? MAX_LONGITUDE : MAX_LATITUDE;
      if (value === undefined) problems[edge] = "notANumber";
      else if (Math.abs(value) > limit) {
        problems[edge] = limit === MAX_LONGITUDE ? "longitudeRange" : "latitudeRange";
      } else edges[edge] = value;
    }
    const { west, south, east, north } = edges;
    if (south !== undefined && north !== undefined && north <= south) {
      problems.north = "northBelowSouth";
    }
    if (
      west !== undefined &&
      south !== undefined &&
      east !== undefined &&
      north !== undefined &&
      north > south
    ) {
      region = { kind: "box", west, south, east, north, detail: draft.detail };
    }
  } else if (draft.kind === "country") {
    const code = draft.code.trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code)) region = { kind: "country", code, detail: draft.detail };
    else problems.code = "countryCode";
  } else if (!draft.world) {
    problems.area = "nothingPicked";
  }
  if (Object.keys(problems).length > 0) return { problems };
  // The contract has the last word, so the server never refuses what the picker let through.
  const parsed = mapAreaSchema.safeParse({ region, world: draft.world });
  return parsed.success ? { area: parsed.data } : { problems: { area: "nothingPicked" } };
}

/** A country's name in the page's language, such as "Poland" for PL; none for an unknown code. */
export function countryName(code: string, language: string): string | undefined {
  if (!/^[A-Z]{2}$/.test(code)) return undefined;
  try {
    const name = new Intl.DisplayNames(language, { type: "region", fallback: "none" }).of(code);
    return name === code ? undefined : name;
  } catch {
    return undefined;
  }
}
