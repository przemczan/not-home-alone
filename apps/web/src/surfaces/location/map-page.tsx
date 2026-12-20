import { cn, ErrorState, Icon, LoadingState, PageLayout } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { setLocationWatching, useLocationPlaces, useLocationSharing } from "../../api/location.ts";
import { useFormatRecent } from "../../shell/format-moment.ts";
import { FamilyMap } from "./family-map.tsx";
import { LocationHeader } from "./location-header.tsx";
import { isOnMap, useLocationPeople, type LocationPerson } from "./location-people.ts";
import type { MapMarker, MapYou } from "./map-view.ts";
import { MemberCard } from "./member-card.tsx";
import { MemberList } from "./member-list.tsx";
import { isStale, useAgo } from "./member-location.tsx";
import { memberOnMapHref } from "./paths.ts";
import { mapPlacesOf } from "./places.ts";
import { useClock } from "./use-clock.ts";
import { useLocateNow, type LocateNow } from "./use-locate-now.ts";

/** The server forgets a map that stops renewing; it renews every minute (docs/location/api.md). */
const WATCH_RENEW_MS = 60_000;

/** The watching requests, sent one after another so an older list never lands after a newer one. */
let watchingSent: Promise<void> = Promise.resolve();

/** Best effort: one that fails only lets the phones fall back to their slower rhythm for a while. */
function sendWatching(memberIds: readonly string[]): void {
  watchingSent = watchingSent.then(() => setLocationWatching(memberIds)).catch(() => undefined);
}

/**
 * Tells the server which members the open map shows, once they are known and every minute while
 * the page is in view, so their phones stay live; and that it closed, as it unmounts or the tab
 * goes to the background, so no phone stays live for a map nobody looks at.
 */
function useWatching(memberIds: readonly string[] | undefined): void {
  const key = memberIds?.toSorted().join(",");

  useEffect(() => {
    if (key === undefined) return undefined;
    const ids = key === "" ? [] : key.split(",");
    if (!document.hidden) sendWatching(ids);
    const timer = window.setInterval(() => {
      if (!document.hidden) sendWatching(ids);
    }, WATCH_RENEW_MS);
    const onVisibilityChange = () => {
      sendWatching(document.hidden ? [] : ids);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [key]);

  useEffect(
    () => () => {
      sendWatching([]);
    },
    [],
  );
}

/**
 * The split view: the pane (list or card) beside the map; on a phone the map above the pane, or
 * the pane alone when the map isn't needed there.
 */
export function LocationSplit({
  pane,
  map,
  mapOnPhone = true,
}: {
  readonly pane: ReactNode;
  readonly map: ReactNode;
  readonly mapOnPhone?: boolean;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col border-0 border-t border-solid border-border md:flex-row lg:rounded-lg lg:border lg:shadow-sm">
      <div className="min-h-0 flex-1 overflow-y-auto md:w-80 md:flex-none md:border-0 md:border-r md:border-solid md:border-border lg:rounded-l-lg">
        {pane}
      </div>
      <div
        className={cn(
          "relative order-first h-72 flex-none overflow-hidden md:order-none md:block md:h-auto md:flex-1 lg:rounded-r-lg",
          !mapOnPhone && "hidden",
        )}
      >
        {map}
      </div>
    </div>
  );
}

/** The markers of everyone on the map, greyed with why for a silent phone or a location off. */
export function useMarkers(
  sharing: readonly LocationPerson[],
  now: Date,
  locating: (person: LocationPerson) => boolean,
): readonly MapMarker[] {
  const { t } = useTranslation("location");
  const ago = useAgo(now);
  const formatRecent = useFormatRecent(now);
  return sharing.filter(isOnMap).flatMap((person): MapMarker[] => {
    const latest = person.location.latest;
    if (latest === undefined) return [];
    const faded =
      person.location.state === "location-off"
        ? {
            icon: "map-pin-off" as const,
            label: t("map.markerOff", { time: formatRecent(latest.recordedAt) }),
          }
        : isStale(latest, now)
          ? { icon: "clock" as const, label: ago(latest.recordedAt) }
          : undefined;
    return [
      {
        id: person.location.memberId,
        name: person.name,
        colour: person.colour,
        avatarUrl: person.avatarUrl,
        longitude: latest.longitude,
        latitude: latest.latitude,
        accuracyM: latest.accuracyM,
        faded,
        locating: locating(person),
      },
    ];
  });
}

/** The caller's own dot, from their newest position; grey while only they see it (design 1.5). */
function youOnMap(you: LocationPerson | undefined): MapYou | undefined {
  const latest = you?.location.latest;
  if (you === undefined || latest === undefined) return undefined;
  const { state } = you.location;
  return {
    colour: you.colour,
    longitude: latest.longitude,
    latitude: latest.latitude,
    accuracyM: latest.accuracyM,
    muted: state === "paused" || state === "not-sharing",
  };
}

/** "Locating Jan…" over the map, for each member whose phone is being asked. */
function LocatingChips({ names }: { readonly names: readonly string[] }) {
  const { t } = useTranslation("location");
  if (names.length === 0) return null;
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-3 left-3 flex flex-col items-start gap-2"
    >
      {names.map((name) => (
        <span
          key={name}
          className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 type-caption font-semibold text-foreground shadow-md"
        >
          <Icon name="loader-circle" size={14} className="animate-spin" />
          {t("locate.locatingName", { name })}
        </span>
      ))}
    </div>
  );
}

/** Whether the person's phone is being asked for a position now. */
function isLocating(locate: LocateNow, person: LocationPerson): boolean {
  return (
    locate.phaseOf(person.location.memberId, person.location.latest?.recordedAt) === "locating"
  );
}

/**
 * The family map (1.1): who shares with the caller, newest first, beside their markers. A member
 * picked from the list or the map opens their card in place of the list, at `?member=` (1.2).
 */
export function MapPage({ memberId }: { readonly memberId?: string | undefined }) {
  const { t } = useTranslation("location");
  const now = useClock();
  const navigate = useNavigate();
  const { people, error, retry, retrying } = useLocationPeople();
  const historyDays = useLocationSharing().data?.historyDays;
  const places = useLocationPlaces().data?.places;
  const mapPlaces = useMemo(
    () => (places === undefined ? undefined : mapPlacesOf(places)),
    [places],
  );

  const sharing = people?.sharing ?? [];
  const locate = useLocateNow();
  const markers = useMarkers(sharing, now, (person) => isLocating(locate, person));
  const you = youOnMap(people?.you);
  useWatching(people === undefined ? undefined : markers.map((marker) => marker.id));

  const selected = [...sharing, ...(people?.notOnMap ?? [])].find(
    (person) => person.location.memberId === memberId,
  );

  let pane: ReactNode;
  if (people === undefined) {
    pane =
      error === null ? (
        <LoadingState label={t("map.loading")} className="p-4" />
      ) : (
        <div className="p-4">
          <ErrorState
            title={t("map.loadFailed")}
            onRetry={retry}
            retryLabel={t("settings.states.tryAgain", { ns: "common" })}
            retrying={retrying}
          />
        </div>
      );
  } else if (selected === undefined) {
    pane = <MemberList people={people} now={now} />;
  } else {
    pane = <MemberCard person={selected} now={now} historyDays={historyDays} locate={locate} />;
  }

  return (
    <PageLayout fill>
      {/* The page padding the split view leaves out under 1024px, as Chat's. */}
      <div className="flex-none px-4 pt-4 pb-3 md:px-page md:pt-page md:pb-4 lg:p-0 lg:pb-4">
        <LocationHeader current="map" />
      </div>
      <LocationSplit
        pane={pane}
        map={
          <>
            <FamilyMap
              markers={markers}
              you={you}
              places={mapPlaces}
              selectedId={selected === undefined ? undefined : memberId}
              onSelect={(id) => {
                void navigate({ href: memberOnMapHref(id) });
              }}
            />
            <LocatingChips
              names={sharing.filter((person) => isLocating(locate, person)).map((p) => p.name)}
            />
          </>
        }
      />
    </PageLayout>
  );
}
