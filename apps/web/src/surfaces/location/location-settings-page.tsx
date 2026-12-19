import {
  historyDayChoices,
  hostedMapProviders,
  problemTypes,
  type HistoryDays,
  type HostedMap,
  type HostedMapProvider,
  type LocationSettings,
} from "@nothomealone/contracts";
import {
  Alert,
  Input,
  PageHeader,
  PageLayout,
  RadioGroup,
  Select,
  Switch,
  useToast,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useChangeLocationSettings, useLocationSettings } from "../../api/location.ts";
import { AdminGate } from "../../shell/admin-gate.tsx";
import { BackLink } from "../../shell/back-link.tsx";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { SettingsFormSection } from "../../shell/settings-form-section.tsx";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";
import { DownloadMapSection, MapFileSection } from "./map-file-sections.tsx";
import { mapPath } from "./paths.ts";

/**
 * The family's Location settings at `/location/settings`, an admin's (docs/location/spec.md#settings):
 * how long history is kept, the map file and its download, and a hosted map instead.
 */
export function LocationSettingsPage() {
  return (
    <AdminGate>
      <LocationSettingsScreen />
    </AdminGate>
  );
}

function LocationSettingsScreen() {
  const { t } = useTranslation("location");
  const settings = useLocationSettings();
  return (
    <PageLayout>
      <PageHeader
        back={<BackLink to={mapPath} label={t("adminSettings.back")} />}
        title={t("adminSettings.title")}
        description={t("adminSettings.intro")}
      />
      {/* A failed refetch, such as while a download's progress is polled, keeps the edits shown. */}
      {settings.data !== undefined ? (
        <>
          <HistorySection settings={settings.data} />
          <MapFileSection settings={settings.data} />
          <DownloadMapSection settings={settings.data} />
          <HostedMapSection settings={settings.data} />
        </>
      ) : (
        <SettingsLoadState
          title={t("adminSettings.title")}
          query={settings}
          loadFailed={t("adminSettings.loadFailed")}
          rows={4}
        />
      )}
    </PageLayout>
  );
}

/** The words for a change of the settings the server refused. */
function changeErrorText(error: unknown, t: TFunction<"location">): string {
  switch (problemTypeOf(error)) {
    case problemTypes.forbidden:
      return t("adminSettings.forbidden");
    case problemTypes.validationFailed:
      return t("adminSettings.invalid");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}

/** "History": how many days of positions are kept. */
function HistorySection({ settings }: { readonly settings: LocationSettings }) {
  const { t } = useTranslation("location");
  const toast = useToast();
  const change = useChangeLocationSettings();
  const [days, setDays] = useState<HistoryDays>(settings.historyDays);

  function submit() {
    change.mutate(
      { historyDays: days },
      {
        onSuccess: (saved) => {
          setDays(saved.historyDays);
          toast.show({ tone: "success", title: t("adminSettings.history.saved") });
        },
      },
    );
  }

  return (
    <SettingsFormSection
      title={t("adminSettings.history.title")}
      description={t("adminSettings.history.description")}
      saving={change.isPending}
      error={change.error === null ? undefined : changeErrorText(change.error, t)}
      onSubmit={submit}
    >
      <Select
        label={t("adminSettings.history.label")}
        className="w-field-md max-w-full"
        value={String(days)}
        options={historyDayChoices.map((choice) => ({
          value: String(choice),
          label:
            choice === 0
              ? t("adminSettings.history.newestOnly")
              : t("adminSettings.history.days", { count: choice }),
        }))}
        onChange={(value) => {
          const chosen = historyDayChoices.find((choice) => String(choice) === value);
          if (chosen === undefined) return;
          setDays(chosen);
          change.reset();
        }}
      />
    </SettingsFormSection>
  );
}

/** The map file, or a hosted provider, as the hosted-map picker offers them. */
type MapSourceChoice = "map-file" | HostedMapProvider;

const sourceChoices: readonly MapSourceChoice[] = ["map-file", ...hostedMapProviders];

/** The providers that take the family's own key (docs/location/maps.md#a-hosted-map). */
function needsKey(source: MapSourceChoice): source is "maptiler" | "stadia" {
  return source === "maptiler" || source === "stadia";
}

/**
 * "Hosted map": the family's map file, or a hosted provider, with the family's key where it needs
 * one, and Google Maps in the Play build's app. Any of them sees which areas members look at, so
 * the warning stays while one is picked.
 */
function HostedMapSection({ settings }: { readonly settings: LocationSettings }) {
  const { t } = useTranslation("location");
  const toast = useToast();
  const change = useChangeLocationSettings();
  const [source, setSource] = useState<MapSourceChoice>(settings.hostedMap.provider ?? "map-file");
  const [apiKey, setApiKey] = useState(settings.hostedMap.apiKey ?? "");
  const [googleMaps, setGoogleMaps] = useState(settings.hostedMap.googleMapsInPlayApp);
  const [checked, setChecked] = useState(false);

  const key = apiKey.trim();
  const keyMissing = needsKey(source) && key === "";

  function edit(apply: () => void) {
    apply();
    change.reset();
  }

  function submit() {
    setChecked(true);
    if (keyMissing) return;
    const hostedMap: HostedMap = {
      provider: source === "map-file" ? null : source,
      apiKey: needsKey(source) ? key : null,
      googleMapsInPlayApp: googleMaps,
    };
    change.mutate(
      { hostedMap },
      {
        onSuccess: (saved) => {
          setSource(saved.hostedMap.provider ?? "map-file");
          setApiKey(saved.hostedMap.apiKey ?? "");
          setGoogleMaps(saved.hostedMap.googleMapsInPlayApp);
          setChecked(false);
          toast.show({ tone: "success", title: t("adminSettings.hosted.saved") });
        },
      },
    );
  }

  return (
    <SettingsFormSection
      title={t("adminSettings.hosted.title")}
      description={t("adminSettings.hosted.description")}
      saving={change.isPending}
      error={change.error === null ? undefined : changeErrorText(change.error, t)}
      onSubmit={submit}
    >
      <RadioGroup
        label={t("adminSettings.hosted.sourceLabel")}
        value={source}
        onChange={(value) => {
          const chosen = sourceChoices.find((choice) => choice === value);
          if (chosen === undefined) return;
          edit(() => {
            setSource(chosen);
            // One provider's key never goes to another: the saved key only for its own provider.
            setApiKey(
              chosen === settings.hostedMap.provider ? (settings.hostedMap.apiKey ?? "") : "",
            );
          });
        }}
        options={sourceChoices.map((choice) => ({
          value: choice,
          label: t(`adminSettings.hosted.sources.${sourceKeys[choice]}.label`),
          description: t(`adminSettings.hosted.sources.${sourceKeys[choice]}.description`),
        }))}
      />
      {needsKey(source) ? (
        <Input
          label={t("adminSettings.hosted.apiKey")}
          hint={t("adminSettings.hosted.apiKeyHint", { provider: providerName(source, t) })}
          error={
            checked && keyMissing
              ? t("adminSettings.hosted.apiKeyMissing", { provider: providerName(source, t) })
              : undefined
          }
          className="w-full"
          autoComplete="off"
          spellCheck={false}
          maxLength={200}
          value={apiKey}
          onChange={(event) => {
            edit(() => setApiKey(event.target.value));
          }}
        />
      ) : null}
      <Switch
        label={t("adminSettings.hosted.googleMaps")}
        description={t("adminSettings.hosted.googleMapsDescription")}
        checked={googleMaps}
        onChange={(on) => {
          edit(() => setGoogleMaps(on));
        }}
      />
      {source !== "map-file" || googleMaps ? (
        <Alert tone="warning" title={t("adminSettings.hosted.warningTitle")}>
          {t("adminSettings.hosted.warning")}
        </Alert>
      ) : null}
    </SettingsFormSection>
  );
}

/** The key of each source's words, as `map-file` can't stand in a key the apps read. */
const sourceKeys: Readonly<Record<MapSourceChoice, string>> = {
  "map-file": "mapFile",
  openfreemap: "openfreemap",
  maptiler: "maptiler",
  stadia: "stadia",
};

function providerName(source: "maptiler" | "stadia", t: TFunction<"location">): string {
  return t(`adminSettings.hosted.sources.${source}.label`);
}
