// MapLibre's styles load with the map, only on the map's pages (maplibre.css says why it's layered).
// oxlint-disable-next-line no-restricted-imports, import/no-unassigned-import
import "./maplibre.css";
// This module is a lazy chunk: a value imported from @nothomealone/contracts would move Zod into a
// chunk shared with main.tsx that runs before zod-without-eval.ts, and break the CSP. Types only.
import { Avatar, Icon, IconButton, cn } from "@nothomealone/design-system";
import {
  AttributionControl,
  LngLatBounds,
  Map as MapLibre,
  Marker,
  setWorkerUrl,
  type ExpressionSpecification,
  type GeoJSONSource,
} from "maplibre-gl";
// MapLibre's ESM build finds its worker next to itself with `new URL(…, import.meta.url)`, which
// the bundle doesn't follow: the worker is bundled on its own and handed over by URL, from the
// app's origin, as the CSP's worker-src 'self' asks.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { tokenColour } from "./map-appearance.ts";
import type {
  MapLibreStyle,
  MapMarker,
  MapPath,
  MapPlace,
  MapSpot,
  MapViewProps,
  MapYou,
} from "./map-view.ts";
import { PlaceGlyph } from "./place-icons.tsx";

setWorkerUrl(workerUrl);

const ACCURACY_SOURCE = "nha-accuracy";
const PATH_SOURCE = "nha-path";
const PLACES_SOURCE = "nha-places";
const YOU_SOURCE = "nha-you";

/** The map's own sources, drawn over the style's; their tiles say nothing of the style's. */
const OVERLAY_SOURCES: ReadonlySet<string> = new Set([
  ACCURACY_SOURCE,
  PATH_SOURCE,
  PLACES_SOURCE,
  YOU_SOURCE,
]);

/** The Earth's circumference over a 512px world at zoom 0: metres per pixel at the equator. */
const EQUATOR_METRES_PER_PIXEL = 40_075_016.686 / 512;

/** Zoomed in this far, at most, to show one member or a few close together. */
const CLOSE_ZOOM = 15;

/** Room kept around everyone shown, for the pins above their spots and the controls. */
const FIT_PADDING = 64;

const EASE_MS = 400;

type GeoJsonData = Parameters<GeoJSONSource["setData"]>[0];

/** A radius in metres on the ground as pixels at zoom 0, which a layer doubles per zoom. */
function radiusAtZoom0(metres: number, latitude: number): number {
  return metres / (EQUATOR_METRES_PER_PIXEL * Math.cos((latitude * Math.PI) / 180));
}

/** A circle's radius that stays the same on the ground: twice the pixels at each zoom. */
const groundRadius: ExpressionSpecification = [
  "interpolate",
  ["exponential", 2],
  ["zoom"],
  0,
  ["get", "radius0"],
  24,
  ["*", ["get", "radius0"], 2 ** 24],
];

/** The caller's dot's colour token: theirs, or grey while only they see it. */
function youColourToken(you: MapYou): string {
  return you.muted ? "subtle-foreground" : `member-${you.colour}`;
}

/**
 * Each marker's accuracy ring and the caller's, its radius at zoom 0 in pixels, which the layer
 * doubles per zoom.
 */
function accuracyData(markers: readonly MapMarker[], you: MapYou | undefined): GeoJsonData {
  const rings = [
    ...markers.map((marker) => ({
      spot: marker,
      token: marker.faded === undefined ? `member-${marker.colour}` : "subtle-foreground",
    })),
    ...(you === undefined ? [] : [{ spot: you, token: youColourToken(you) }]),
  ];
  return {
    type: "FeatureCollection",
    features: rings.map(({ spot, token }) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [spot.longitude, spot.latitude] },
      properties: {
        radius0: radiusAtZoom0(spot.accuracyM, spot.latitude),
        colour: tokenColour(token),
      },
    })),
  };
}

/** The caller's dot, when they have one. */
function youData(you: MapYou | undefined): GeoJsonData {
  return {
    type: "FeatureCollection",
    features:
      you === undefined
        ? []
        : [
            {
              type: "Feature",
              geometry: { type: "Point", coordinates: [you.longitude, you.latitude] },
              properties: { colour: tokenColour(youColourToken(you)) },
            },
          ],
  };
}

/** Each place's circle: faint, or stronger for the place open or being changed. */
function placesData(places: readonly MapPlace[]): GeoJsonData {
  return {
    type: "FeatureCollection",
    features: places.map((place) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [place.longitude, place.latitude] },
      properties: {
        radius0: radiusAtZoom0(place.radiusM, place.latitude),
        colour: tokenColour("primary"),
        fill: place.emphasised === true ? 0.18 : 0.08,
        stroke: place.emphasised === true ? 2 : 1,
      },
    })),
  };
}

function pathData(path: MapPath | undefined): GeoJsonData {
  if (path === undefined || path.coordinates.length < 2) {
    return { type: "FeatureCollection", features: [] };
  }
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: path.coordinates.map(([lng, lat]) => [lng, lat]),
        },
        properties: { colour: tokenColour(`member-${path.colour}`) },
      },
    ],
  };
}

/**
 * The places, the rings, the path and the caller's dot, under the markers; added once the map's
 * style loaded.
 */
function addOverlays(map: MapLibre): void {
  map.addSource(PLACES_SOURCE, { type: "geojson", data: placesData([]) });
  map.addSource(ACCURACY_SOURCE, { type: "geojson", data: accuracyData([], undefined) });
  map.addSource(PATH_SOURCE, { type: "geojson", data: pathData(undefined) });
  map.addSource(YOU_SOURCE, { type: "geojson", data: youData(undefined) });
  map.addLayer({
    id: PLACES_SOURCE,
    type: "circle",
    source: PLACES_SOURCE,
    paint: {
      "circle-radius": groundRadius,
      "circle-color": ["get", "colour"],
      "circle-opacity": ["get", "fill"],
      "circle-stroke-color": ["get", "colour"],
      "circle-stroke-width": ["get", "stroke"],
      "circle-stroke-opacity": 0.7,
    },
  });
  map.addLayer({
    id: PATH_SOURCE,
    type: "line",
    source: PATH_SOURCE,
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": ["get", "colour"], "line-width": 4, "line-opacity": 0.85 },
  });
  map.addLayer({
    id: ACCURACY_SOURCE,
    type: "circle",
    source: ACCURACY_SOURCE,
    paint: {
      // The accuracy in metres stays the same on the ground.
      "circle-radius": groundRadius,
      "circle-color": ["get", "colour"],
      "circle-opacity": 0.12,
      "circle-stroke-color": ["get", "colour"],
      "circle-stroke-width": 1,
      "circle-stroke-opacity": 0.5,
    },
  });
  map.addLayer({
    id: YOU_SOURCE,
    type: "circle",
    source: YOU_SOURCE,
    paint: {
      "circle-radius": 7,
      "circle-color": ["get", "colour"],
      "circle-stroke-color": tokenColour("white"),
      "circle-stroke-width": 2,
    },
  });
}

/** Takes the map and the element MapLibre drew it in off the page. */
function discard(map: MapLibre): void {
  const container = map.getContainer();
  map.remove();
  container.remove();
}

/** Every spot shown: the markers and the path. */
function spotsOf(markers: readonly MapMarker[], path: MapPath | undefined): MapSpot[] {
  return [
    ...markers.map((marker) => [marker.longitude, marker.latitude] as const),
    ...(path?.coordinates ?? []),
  ];
}

/** Frames everyone shown; one spot alone is centred, close up. */
function showEveryone(map: MapLibre, spots: readonly MapSpot[], animate: boolean): void {
  const [first] = spots;
  if (first === undefined) return;
  const bounds = spots.reduce(
    (box, [lng, lat]) => box.extend([lng, lat]),
    new LngLatBounds([first[0], first[1]], [first[0], first[1]]),
  );
  map.fitBounds(bounds, {
    padding: FIT_PADDING,
    maxZoom: CLOSE_ZOOM,
    duration: animate ? EASE_MS : 0,
  });
}

/**
 * The family's map, drawn with MapLibre GL JS: the members' markers with their accuracy rings, the
 * caller's dot, a day's path, the attribution, and zoom and "Show everyone" controls. Loaded on its
 * own, only on the map's pages (docs/location/maps.md#map-libraries).
 *
 * A new style draws a new map from scratch, never on top of the old one; the old map stays in view
 * until the new one is drawn (docs/location/design/location-fixes.html#a-source).
 */
export function MaplibreMap({
  mapStyle,
  attribution,
  markers,
  you,
  path,
  frameKey,
  selectedId,
  onSelect,
  places,
  frameSpots,
  onCentreChange,
  label,
  loadFailed,
  attempt = 0,
}: MapViewProps) {
  const { t } = useTranslation("location");
  const hostRef = useRef<HTMLDivElement>(null);
  // The map drawn, once its style loaded and the rings and path have their layers.
  const [map, setMap] = useState<MapLibre>();
  // The same, for the effect drawing the next map, which starts where it stands.
  const drawn = useRef<MapLibre>(undefined);
  // Maps of an earlier style, kept in view until the next one is drawn.
  const retired = useRef<MapLibre[]>([]);
  // The map framed last and what for; a map of a new style starts where the old one stood.
  const framed = useRef<{ readonly map: MapLibre; readonly key: string | undefined }>(undefined);
  // A failure counts for the style and the try it happened in.
  const [failure, setFailure] = useState<{
    readonly style: MapLibreStyle;
    readonly attempt: number;
  }>();
  const failed = failure?.style === mapStyle && failure.attempt === attempt;

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) return undefined;
    // Hidden until drawn, over the map it replaces.
    const container = document.createElement("div");
    container.className = "invisible absolute inset-0";
    host.append(container);
    const shown = drawn.current;
    const created = new MapLibre({
      container,
      style: mapStyle,
      ...(shown === undefined ? {} : { center: shown.getCenter(), zoom: shown.getZoom() }),
      attributionControl: false,
      // A family map is read north up: no rotating or tilting by accident.
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });
    created.touchZoomRotate.disableRotation();
    created.keyboard.disableRotation();
    created.addControl(
      new AttributionControl({ compact: false, customAttribution: attribution }),
      "bottom-right",
    );
    // An error before the style is in, such as its URL failing, leaves nothing to draw, and so do
    // tiles that failed with none of the style's drawn, such as a provider refusing the key. A
    // tile missing once others drew leaves the rest of the map as it is.
    const fail = () => {
      setFailure({ style: mapStyle, attempt });
    };
    let styleLoaded = false;
    let tileFailed = false;
    let tileDrawn = false;
    created.once("style.load", () => {
      styleLoaded = true;
    });
    created.on("sourcedata", (event) => {
      if (event.tile !== undefined && !OVERLAY_SOURCES.has(event.sourceId)) tileDrawn = true;
    });
    created.on("error", (event) => {
      if (!styleLoaded) fail();
      else if ("tile" in event) tileFailed = true;
    });
    created.on("idle", () => {
      if (tileFailed && !tileDrawn) fail();
    });
    created.on("load", () => {
      addOverlays(created);
      container.classList.remove("invisible");
      for (const old of retired.current) discard(old);
      retired.current = [];
      if (shown !== undefined && framed.current?.map === shown) {
        framed.current = { ...framed.current, map: created };
      }
      drawn.current = created;
      setMap(created);
    });
    return () => {
      // The map drawn stays until the next one is; one never drawn has nothing to show.
      if (drawn.current === created) retired.current.push(created);
      else discard(created);
    };
  }, [mapStyle, attribution, attempt]);

  // Declared after the map's effect, so it runs after it as the map leaves the page.
  useEffect(
    () => () => {
      for (const old of retired.current) discard(old);
      retired.current = [];
      drawn.current = undefined;
    },
    [],
  );

  useEffect(() => {
    void map?.getSource<GeoJSONSource>(ACCURACY_SOURCE)?.setData(accuracyData(markers, you));
  }, [map, markers, you]);

  useEffect(() => {
    void map?.getSource<GeoJSONSource>(YOU_SOURCE)?.setData(youData(you));
  }, [map, you]);

  useEffect(() => {
    void map?.getSource<GeoJSONSource>(PATH_SOURCE)?.setData(pathData(path));
  }, [map, path]);

  useEffect(() => {
    void map?.getSource<GeoJSONSource>(PLACES_SOURCE)?.setData(placesData(places ?? []));
  }, [map, places]);

  // Read through a ref, so a new callback each render doesn't subscribe again.
  const centreChanged = useRef(onCentreChange);
  useEffect(() => {
    centreChanged.current = onCentreChange;
  });
  useEffect(() => {
    if (map === undefined) return undefined;
    const tell = () => {
      const { lng, lat } = map.getCenter();
      centreChanged.current?.({ longitude: lng, latitude: lat });
    };
    tell();
    map.on("move", tell);
    return () => {
      map.off("move", tell);
    };
  }, [map]);

  const spots =
    frameSpots !== undefined && frameSpots.length > 0 ? frameSpots : spotsOf(markers, path);
  const hasSpots = spots.length > 0;

  // Frames everyone once there is someone to show: the spots asked for, such as a place's circle,
  // else the whole path when there is one, else the member picked, close up. A new `frameKey`,
  // such as another day, frames again; otherwise the member moves the map themselves.
  useEffect(() => {
    if (map === undefined || !hasSpots) return;
    if (framed.current?.map === map && framed.current.key === frameKey) return;
    framed.current = { map, key: frameKey };
    const selected = markers.find((marker) => marker.id === selectedId);
    if (path !== undefined || selected === undefined || frameSpots !== undefined) {
      showEveryone(map, spots, false);
    } else map.jumpTo({ center: [selected.longitude, selected.latitude], zoom: CLOSE_ZOOM });
  });

  // A member picked from the list or a marker is brought into view, once per pick: their next
  // positions don't pull the map back from where the member moved it.
  const eased = useRef(selectedId);
  useEffect(() => {
    if (map === undefined || eased.current === selectedId) return;
    eased.current = selectedId;
    const selected = markers.find((marker) => marker.id === selectedId);
    if (selected === undefined) return;
    map.easeTo({
      center: [selected.longitude, selected.latitude],
      zoom: Math.max(map.getZoom(), CLOSE_ZOOM - 1),
      duration: EASE_MS,
    });
  });

  return (
    <div className="relative size-full" role="region" aria-label={label}>
      <div ref={hostRef} className="absolute inset-0" />
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center bg-muted p-6">
          {loadFailed}
        </div>
      )}
      {map !== undefined &&
        places?.map((place) =>
          place.name === undefined ? null : <PlaceLabel key={place.id} map={map} place={place} />,
        )}
      {map !== undefined &&
        markers.map((marker) => (
          <MarkerPin
            key={marker.id}
            map={map}
            marker={marker}
            selected={marker.id === selectedId}
            onSelect={onSelect}
          />
        ))}
      <div className="absolute top-3 right-3 flex flex-col gap-2">
        <div className="flex flex-col overflow-hidden rounded-md bg-card shadow-sm">
          <IconButton
            variant="secondary"
            icon={<Icon name="plus" size={20} />}
            label={t("map.controls.zoomIn")}
            disabled={map === undefined}
            onClick={() => map?.zoomIn({ duration: EASE_MS })}
          />
          <IconButton
            variant="secondary"
            icon={<Icon name="minus" size={20} />}
            label={t("map.controls.zoomOut")}
            disabled={map === undefined}
            onClick={() => map?.zoomOut({ duration: EASE_MS })}
          />
        </div>
        <IconButton
          variant="secondary"
          className="bg-card shadow-sm"
          icon={<Icon name="scan" size={20} />}
          label={t("map.controls.showEveryone")}
          disabled={map === undefined || !hasSpots}
          onClick={() => {
            if (map !== undefined) showEveryone(map, spots, true);
          }}
        />
      </div>
    </div>
  );
}

/**
 * A member's marker: a pin with their avatar in their colour, greyed with a flag saying why when
 * their phone stopped sending or their location is off. MapLibre places the element; React draws
 * into it.
 */
function MarkerPin({
  map,
  marker,
  selected,
  onSelect,
}: {
  readonly map: MapLibre;
  readonly marker: MapMarker;
  readonly selected: boolean;
  readonly onSelect: ((id: string) => void) | undefined;
}) {
  const [element] = useState(() => document.createElement("div"));
  const [pin] = useState(() => new Marker({ element, anchor: "bottom" }));

  // Moved in place rather than added again, so a marker focused keeps its focus as it moves.
  const { longitude, latitude } = marker;
  useEffect(() => {
    pin.setLngLat([longitude, latitude]);
  }, [pin, longitude, latitude]);

  useEffect(() => {
    pin.addTo(map);
    return () => {
      pin.remove();
    };
  }, [pin, map]);

  useEffect(() => {
    if (!selected) return undefined;
    // The member picked sits above the others.
    pin.addClassName("z-10");
    return () => {
      pin.removeClassName("z-10");
    };
  }, [pin, selected]);

  const faded = marker.faded;
  const pinClassName = cn(
    "flex flex-col items-center transition-transform",
    selected && "scale-125",
    faded !== undefined && "opacity-70 grayscale",
  );
  const pinContent = (
    <>
      <span className="relative flex">
        {marker.locating === true && (
          <span
            aria-hidden="true"
            className="absolute inset-0 animate-ping rounded-full bg-primary motion-reduce:animate-none motion-reduce:opacity-30"
          />
        )}
        <Avatar
          name={marker.name}
          {...(marker.avatarUrl === undefined ? {} : { src: marker.avatarUrl })}
          color={marker.colour}
          size="md"
          className={cn("relative shadow-md", selected && "ring-4")}
        />
      </span>
      <span aria-hidden="true" className="-mt-1 size-2 rotate-45 bg-card shadow-sm" />
    </>
  );
  return createPortal(
    <div className="flex flex-col items-center">
      {faded !== undefined && (
        <span className="mb-1 inline-flex items-center gap-1 rounded-sm bg-card px-1.5 py-0.5 type-caption whitespace-nowrap text-muted-foreground shadow-sm">
          <Icon name={faded.icon} size={14} />
          {faded.label}
        </span>
      )}
      {onSelect === undefined ? (
        <div role="img" aria-label={marker.name} className={pinClassName}>
          {pinContent}
        </div>
      ) : (
        <button
          type="button"
          aria-label={marker.name}
          aria-pressed={selected}
          className={cn(pinClassName, "cursor-pointer border-0 bg-transparent p-0")}
          onClick={(event) => {
            // The map under the marker isn't clicked as well.
            event.stopPropagation();
            onSelect(marker.id);
          }}
        >
          {pinContent}
        </button>
      )}
    </div>,
    element,
  );
}

/** A place's name on its circle; MapLibre places the element, React draws into it. */
function PlaceLabel({ map, place }: { readonly map: MapLibre; readonly place: MapPlace }) {
  const [element] = useState(() => document.createElement("div"));
  const [label] = useState(() => new Marker({ element, anchor: "center" }));

  const { longitude, latitude } = place;
  useEffect(() => {
    label.setLngLat([longitude, latitude]);
  }, [label, longitude, latitude]);

  useEffect(() => {
    label.addTo(map);
    return () => {
      label.remove();
    };
  }, [label, map]);

  return createPortal(
    <span
      className={cn(
        "pointer-events-none inline-flex items-center gap-1 rounded-sm bg-card px-1.5 py-0.5 type-caption font-semibold whitespace-nowrap shadow-sm",
        place.emphasised === true ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <PlaceGlyph icon={place.icon} size={14} />
      {place.name}
    </span>,
    element,
  );
}
