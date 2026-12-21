import type { LocationMap, MemberColour, PlaceIcon } from "@nothomealone/contracts";
import type { IconName } from "@nothomealone/design-system";
import type { MapOptions } from "maplibre-gl";
import type { ReactNode } from "react";

/** A member's marker: a pin with their avatar in their colour, and a ring for the accuracy. */
export interface MapMarker {
  readonly id: string;
  readonly name: string;
  readonly colour: MemberColour;
  readonly avatarUrl?: string | undefined;
  readonly longitude: number;
  readonly latitude: number;
  readonly accuracyM: number;
  /**
   * Greyed, with a flag saying why: a phone that stopped sending ("3 h ago"), or a Child's
   * location off ("Location off · 14:02").
   */
  readonly faded?: { readonly icon: IconName; readonly label: string } | undefined;
  /** Their phone is being asked for a fresh position ("Locate now"): the marker pulses. */
  readonly locating?: boolean | undefined;
}

/**
 * The caller's own dot (design 1.5): in their colour with a white ring and their accuracy ring, no
 * pin and no initials, so it never reads as another member; grey while they don't share.
 */
export interface MapYou {
  readonly colour: MemberColour;
  readonly longitude: number;
  readonly latitude: number;
  readonly accuracyM: number;
  /** Paused or not sharing: only the caller sees it. */
  readonly muted: boolean;
}

/** A member's path for a day, oldest first, drawn in their colour. */
export interface MapPath {
  readonly colour: MemberColour;
  /** `[longitude, latitude]` pairs. */
  readonly coordinates: readonly (readonly [number, number])[];
}

/** One of the family's places: a circle of its radius on the ground, labelled with its name. */
export interface MapPlace {
  readonly id: string;
  /** Its label; none for a place whose pin is still being dropped. */
  readonly name?: string | undefined;
  readonly longitude: number;
  readonly latitude: number;
  readonly radiusM: number;
  /** Its glyph on the label. */
  readonly icon: PlaceIcon;
  /** Drawn stronger: the place open or being changed. The others are faint. */
  readonly emphasised?: boolean | undefined;
}

/** A spot to frame, `[longitude, latitude]`. */
export type MapSpot = readonly [number, number];

/** Metres in a degree of latitude, near enough for framing a circle. */
const METRES_PER_DEGREE = 111_320;

/** The spots that frame a place's whole circle: its box's corners. */
export function circleSpots(
  place: Pick<MapPlace, "longitude" | "latitude" | "radiusM">,
): MapSpot[] {
  const dLat = place.radiusM / METRES_PER_DEGREE;
  const dLng = dLat / Math.max(Math.cos((place.latitude * Math.PI) / 180), 0.01);
  return [
    [place.longitude - dLng, place.latitude - dLat],
    [place.longitude + dLng, place.latitude + dLat],
  ];
}

/** Where the map's middle is. */
export interface MapCentre {
  readonly longitude: number;
  readonly latitude: number;
}

/** A style document as MapLibre takes it. */
type StyleDocument = Exclude<MapOptions["style"], string | undefined>;

/** The style MapLibre draws: a hosted provider's by URL, or the document the server built. */
export type MapLibreStyle = string | StyleDocument;

/** Whether a document has what every MapLibre style has: version 8, its sources and its layers. */
function isStyleDocument(document: unknown): document is StyleDocument {
  return (
    typeof document === "object" &&
    document !== null &&
    "version" in document &&
    document.version === 8 &&
    "sources" in document &&
    typeof document.sources === "object" &&
    document.sources !== null &&
    "layers" in document &&
    Array.isArray(document.layers)
  );
}

/**
 * The style of a map ready to draw, as MapLibre takes it; undefined for a document that isn't a
 * MapLibre style, which the contract can't promise, as it only says it is an object.
 */
export function mapLibreStyleOf(
  style: NonNullable<LocationMap["style"]>,
): MapLibreStyle | undefined {
  if ("url" in style) return style.url;
  return isStyleDocument(style.document) ? style.document : undefined;
}

export interface MapViewProps {
  readonly mapStyle: MapLibreStyle;
  /** The attribution the map's answer gives, as HTML with links ("© OpenStreetMap"). */
  readonly attribution: string;
  readonly markers: readonly MapMarker[];
  /** The caller's own dot, once they sent a position. */
  readonly you?: MapYou | undefined;
  /** A day's path, framed whole rather than the marker picked. */
  readonly path?: MapPath | undefined;
  /** What the path is of, such as its day: a new key frames the map again. */
  readonly frameKey?: string | undefined;
  /** The marker emphasised, and brought into view when the pick changes. */
  readonly selectedId?: string | undefined;
  /** A marker was clicked; without it the markers are only shown. */
  readonly onSelect?: ((id: string) => void) | undefined;
  /** The family's places, under the markers. */
  readonly places?: readonly MapPlace[] | undefined;
  /** What to frame instead of the markers and the path, such as a place's circle. */
  readonly frameSpots?: readonly MapSpot[] | undefined;
  /** Told where the map's middle is once it is drawn and as it moves, for a pin kept there. */
  readonly onCentreChange?: ((centre: MapCentre) => void) | undefined;
  /** Names the map for screen readers. */
  readonly label: string;
  /** What shows in the map's place when its style, or every tile, failed to load. */
  readonly loadFailed: ReactNode;
  /** Each new value draws the map anew, as "Try again" does. */
  readonly attempt?: number | undefined;
}
