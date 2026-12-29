import type { Place, PlaceAlert } from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PageLayout,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useLocationPlaceAlerts,
  useLocationPlaces,
  useOwnConnectionsChoice,
  useTickLocationPlace,
} from "../../api/location.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { useOnline } from "../../shell/use-online.ts";
import { FamilyMap } from "./family-map.tsx";
import { LocationHeader } from "./location-header.tsx";
import { LocationSplit } from "./map-page.tsx";
import { PlaceGlyph } from "./place-icons.tsx";
import { newPlacePath, placeHref, placesPath } from "./paths.ts";
import {
  alertsOn,
  mapPlacesOf,
  placesSpots,
  useCanEditLocation,
  useMayTickPlaces,
  useRadiusText,
} from "./places.ts";

/** The Location page around a places pane and its map, under the Location tabs. */
export function PlacesLayout({
  pane,
  map,
  mapOnPhone = true,
}: {
  readonly pane: ReactNode;
  readonly map: ReactNode;
  readonly mapOnPhone?: boolean;
}) {
  return (
    <PageLayout fill>
      {/* The page padding the split view leaves out under 1024px, as the map's. */}
      <div className="flex-none px-4 pt-4 pb-3 md:px-page md:pt-page md:pb-4 lg:p-0 lg:pb-4">
        <LocationHeader current="places" />
      </div>
      <LocationSplit
        pane={<div className="flex min-h-full flex-col">{pane}</div>}
        map={map}
        mapOnPhone={mapOnPhone}
      />
    </PageLayout>
  );
}

/** A pane's head: a way back, its title and what sits after it. */
export function PlacePaneHeading({
  id,
  title,
  back,
  after,
}: {
  readonly id: string;
  readonly title: string;
  readonly back?: ReactNode;
  readonly after?: ReactNode;
}) {
  return (
    <div className="flex min-h-14 items-center gap-2 px-4 py-2">
      {back}
      <h2 id={id} className="m-0 min-w-0 flex-1 truncate type-section-title">
        {title}
      </h2>
      {after}
    </div>
  );
}

/** Says connections may know who is at the place, as a Parent ticked it. */
export function MayKnowBadge() {
  const { t } = useTranslation("location");
  return <Badge icon={<Icon name="plug" size={14} />}>{t("places.connections.badge")}</Badge>;
}

/**
 * "Which places may connections know about?", for a Parent while a connection asks and none is
 * ticked: it offers the first place with the home icon, which alone never counts.
 */
function NoneTicked({ places }: { readonly places: readonly Place[] }) {
  const mayTick = useMayTickPlaces();
  const noneTicked = places.every((place) => place.connectionsMayKnow !== true);
  return mayTick && noneTicked ? <TickSuggestion places={places} /> : null;
}

function TickSuggestion({ places }: { readonly places: readonly Place[] }) {
  const { t } = useTranslation("location");
  const choice = useOwnConnectionsChoice();
  const online = useOnline();
  const tick = useTickLocationPlace();
  const suggested = places.find((place) => place.icon === "home");
  if (choice.data === undefined || choice.data.connections.length === 0) return null;
  return (
    <div className="flex flex-col gap-2 px-4 pb-4">
      <Alert
        live={false}
        title={t("places.connections.which")}
        action={
          suggested === undefined ? null : (
            <Button
              variant="secondary"
              // The place's name may be long: it wraps instead of running out of the pane.
              className="h-auto min-h-control-md max-w-full whitespace-normal py-2 text-left"
              loading={tick.isPending}
              disabled={!online}
              onClick={() => {
                tick.mutate({ placeId: suggested.id, ticked: true });
              }}
            >
              {t("places.connections.tick", { place: suggested.name })}
            </Button>
          )
        }
      >
        {t("places.connections.noneTicked")}{" "}
        {suggested === undefined
          ? t("places.connections.editToTick")
          : t("places.connections.suggestion", { place: suggested.name })}
      </Alert>
      {tick.isError ? <Alert tone="danger">{t("places.connections.saveFailed")}</Alert> : null}
    </div>
  );
}

/**
 * A place's row: its name, its radius, whether connections may know who is there and how many of
 * the caller's alerts are on for it.
 */
function PlaceRow({
  place,
  alerts,
}: {
  readonly place: Place;
  readonly alerts: readonly PlaceAlert[];
}) {
  const { t } = useTranslation("location");
  const radiusText = useRadiusText();
  const count = alertsOn(alerts, place.id);
  return (
    <li>
      <Link
        to={placesPath}
        href={placeHref(place.id)}
        className="flex items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-muted focus-visible:bg-muted"
      >
        <span className="flex size-10 flex-none items-center justify-center rounded-full bg-info-subtle text-info-foreground">
          <PlaceGlyph icon={place.icon} size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{place.name}</span>
          <span className="block truncate type-body-sm text-muted-foreground">
            {radiusText(place.radiusM)} ·{" "}
            {count === 0 ? t("places.noAlerts") : t("places.alertsOn", { count })}
          </span>
          {place.connectionsMayKnow === true ? (
            <span className="mt-1 flex">
              <MayKnowBadge />
            </span>
          ) : null}
        </span>
        <Icon name="chevron-right" size={20} className="flex-none text-subtle-foreground" />
      </Link>
    </li>
  );
}

/** The places pane while the places load, or saying they didn't, with a retry. */
export function PlacesNotLoaded({
  places,
}: {
  readonly places: ReturnType<typeof useLocationPlaces>;
}) {
  const { t } = useTranslation("location");
  return places.error === null ? (
    <LoadingState label={t("places.loading")} className="p-4" />
  ) : (
    <div className="p-4">
      <ErrorState
        title={t("places.loadFailed")}
        onRetry={() => void places.refetch()}
        retryLabel={t("places.retry")}
        retrying={places.isFetching}
      />
    </div>
  );
}

/** "Add place": at the pane's foot beside the map, floating over the list on a phone. */
function AddPlaceButton() {
  const { t } = useTranslation("location");
  return (
    <div className="pointer-events-none sticky bottom-0 mt-auto flex justify-end p-4 md:pointer-events-auto md:border-0 md:border-t md:border-solid md:border-border md:bg-card">
      <RouterButtonLink
        to={newPlacePath}
        iconLeft={<Icon name="plus" size={16} />}
        className="pointer-events-auto shadow-lg md:w-full md:shadow-none"
      >
        {t("places.add")}
      </RouterButtonLink>
    </div>
  );
}

/**
 * The Places tab (4.1): the family's places with their radius and how many of the caller's
 * alerts are on for each, beside the map showing them; on a phone the list alone.
 */
export function PlacesPage() {
  const { t } = useTranslation("location");
  const places = useLocationPlaces();
  const alerts = useLocationPlaceAlerts();
  const canEdit = useCanEditLocation();
  const headingId = "location-places";

  const mapPlaces = useMemo(
    () => (places.data === undefined ? undefined : mapPlacesOf(places.data.places)),
    [places.data],
  );

  let content: ReactNode;
  if (places.data === undefined) {
    content = <PlacesNotLoaded places={places} />;
  } else if (places.data.places.length === 0) {
    content = (
      <EmptyState
        icon="map-pin"
        title={t("places.empty.title")}
        description={t("places.empty.body")}
      />
    );
  } else {
    content = (
      <>
        <NoneTicked places={places.data.places} />
        <ul aria-label={t("places.listLabel")} className="m-0 list-none p-0">
          {places.data.places.map((place) => (
            <PlaceRow key={place.id} place={place} alerts={alerts.data?.alerts ?? []} />
          ))}
        </ul>
      </>
    );
  }

  const count = places.data?.places.length ?? 0;
  return (
    <PlacesLayout
      mapOnPhone={false}
      pane={
        <section aria-labelledby={headingId} className="flex flex-1 flex-col">
          <PlacePaneHeading
            id={headingId}
            title={t("places.title")}
            after={count > 0 ? <Badge>{count}</Badge> : undefined}
          />
          {content}
          {canEdit && <AddPlaceButton />}
        </section>
      }
      map={
        <FamilyMap
          markers={[]}
          places={mapPlaces}
          frameSpots={places.data === undefined ? undefined : placesSpots(places.data.places)}
        />
      }
    />
  );
}
