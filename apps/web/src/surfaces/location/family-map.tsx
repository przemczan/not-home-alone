import type { MapSource } from "@nothomealone/contracts";
import { Button, EmptyState, ErrorState, Icon, LoadingState } from "@nothomealone/design-system";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocationMap } from "../../api/location.ts";
import { useSession } from "../../api/session.ts";
import { actsAsAdmin } from "../../shell/acts-as-admin.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { mapLanguageOf, useMapFlavor } from "./map-appearance.ts";
import { mapLibreStyleOf, type MapViewProps } from "./map-view.ts";
import { locationSettingsPath } from "./paths.ts";

// MapLibre is large: its own chunk, loaded only once a map is drawn.
const MaplibreMap = lazy(() =>
  import("./maplibre-map.tsx").then((module) => ({ default: module.MaplibreMap })),
);

export type FamilyMapProps = Omit<
  MapViewProps,
  "mapStyle" | "attribution" | "label" | "loadFailed" | "attempt"
>;

/** Where the map goes while it isn't drawn: the muted area it fills. */
function MapArea({ children }: { readonly children: ReactNode }) {
  return <div className="flex size-full items-center justify-center bg-muted p-6">{children}</div>;
}

/**
 * In the map's place when its style or tiles didn't load (4.2): an admin is told which source
 * failed and offered the settings, anyone else to ask an admin. The list beside it still works.
 */
function MapLoadFailed({
  source,
  admin,
  tryAgain,
}: {
  readonly source: MapSource;
  readonly admin: boolean;
  readonly tryAgain: () => void;
}) {
  const { t } = useTranslation("location");
  const tryAgainLabel = t("settings.states.tryAgain", { ns: "common" });
  let description = t("map.failed.askAdmin");
  if (admin) {
    description =
      source === "map-file"
        ? t("map.failed.mapFile")
        : t(source === "openfreemap" ? "map.failed.hostedNoKey" : "map.failed.hosted", {
            provider: t(`adminSettings.hosted.sources.${source}.label`),
          });
  }
  return (
    <EmptyState
      icon="map"
      title={
        <span role="heading" aria-level={2}>
          {t("map.failed.title")}
        </span>
      }
      description={description}
      action={
        admin ? (
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={tryAgain}>{tryAgainLabel}</Button>
            <RouterButtonLink
              to={locationSettingsPath}
              variant="secondary"
              iconLeft={<Icon name="settings" size={14} />}
            >
              {t("map.failed.settings")}
            </RouterButtonLink>
          </div>
        ) : (
          <Button variant="secondary" onClick={tryAgain}>
            {tryAgainLabel}
          </Button>
        )
      }
    />
  );
}

/**
 * The map in the family's style, light or dark as the app is, labelled in the page's language.
 * Until an admin sets up the map, an admin is asked to set it up and anyone else is told it
 * isn't yet (2.5); the members still show in the list beside it.
 */
export function FamilyMap(props: FamilyMapProps) {
  const { t, i18n } = useTranslation("location");
  const session = useSession();
  const admin = session.data?.signedIn === true && actsAsAdmin(session.data.member);
  const flavor = useMapFlavor();
  const map = useLocationMap(flavor, mapLanguageOf(i18n.language));
  // Each "Try again" draws the map anew.
  const [attempt, setAttempt] = useState(0);

  if (map.isPending) {
    return (
      <MapArea>
        <LoadingState label={t("map.view.loading")} rows={1} className="w-full max-w-90" />
      </MapArea>
    );
  }
  const failed = (
    <MapArea>
      <ErrorState
        title={t("map.view.loadFailed")}
        onRetry={() => void map.refetch()}
        retryLabel={t("settings.states.tryAgain", { ns: "common" })}
        retrying={map.isFetching}
      />
    </MapArea>
  );
  // A refetch that fails keeps the map drawn from the answer before.
  if (map.data === undefined) return failed;
  const { ready, style, attribution, source } = map.data;
  if (!ready || style === null) {
    return (
      <MapArea>
        {admin ? (
          <EmptyState
            icon="map"
            title={
              <span role="heading" aria-level={2}>
                {t("map.setUp.title")}
              </span>
            }
            description={t("map.setUp.body")}
            action={
              <RouterButtonLink to={locationSettingsPath} iconLeft={<Icon name="map" size={14} />}>
                {t("map.setUp.action")}
              </RouterButtonLink>
            }
          />
        ) : (
          <EmptyState
            icon="map"
            title={
              <span role="heading" aria-level={2}>
                {t("map.notSetUp.title")}
              </span>
            }
            description={t("map.notSetUp.body")}
          />
        )}
      </MapArea>
    );
  }
  const mapStyle = mapLibreStyleOf(style);
  if (mapStyle === undefined) return failed;
  return (
    <Suspense
      fallback={
        <MapArea>
          <LoadingState label={t("map.view.loading")} rows={1} className="w-full max-w-90" />
        </MapArea>
      }
    >
      <MaplibreMap
        {...props}
        mapStyle={mapStyle}
        attribution={attribution}
        label={t("map.view.label")}
        attempt={attempt}
        loadFailed={
          <MapLoadFailed
            source={source}
            admin={admin}
            tryAgain={() => {
              // A page keeps the Content Security Policy it loaded with, so a hosted map an admin
              // picked since is only let in by loading the page again.
              if (typeof mapStyle === "string") window.location.reload();
              else setAttempt((count) => count + 1);
            }}
          />
        }
      />
    </Suspense>
  );
}
