import {
  problemTypes,
  type LocationSettings,
  type MapArea,
  type MapDetail,
  type MapDownload,
  type MapFile,
  type MapSize,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  DescriptionList,
  FieldRow,
  Input,
  ProgressBar,
  RadioGroup,
  Section,
  Select,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { useDownloadLocationMap, useMeasureLocationMap } from "../../api/location.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useFormatMoment } from "../../shell/format-moment.ts";
import { formatBytesToRead } from "../../shell/units.ts";
import {
  boxEdges,
  checkArea,
  countryName,
  defaultDetail,
  draftOf,
  type AreaField,
  type AreaProblem,
  type BoxEdge,
  type MapAreaDraft,
  type RegionKind,
} from "./map-area-draft.ts";

/** The key of each detail's words, as `zoom-12` can't stand in a key the apps read. */
const detailKeys: Readonly<Record<MapDetail, "zoom12" | "full">> = {
  "zoom-12": "zoom12",
  full: "full",
};

/** An area in words: "Poland at zoom 12, with the world for context". */
function useDescribeArea(): (area: MapArea) => string {
  const { t, i18n } = useTranslation("location");
  const degrees = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 4 });
  return (area) => {
    const region = area.region;
    if (region === null) return t("adminSettings.area.worldOnly");
    const place =
      region.kind === "country"
        ? (countryName(region.code, i18n.language) ?? region.code)
        : t("adminSettings.area.box", {
            west: degrees.format(region.west),
            south: degrees.format(region.south),
            east: degrees.format(region.east),
            north: degrees.format(region.north),
          });
    const inDetail = t("adminSettings.area.inDetail", {
      region: place,
      detail: t(`adminSettings.area.detail.${detailKeys[region.detail]}`),
    });
    return area.world ? t("adminSettings.area.withWorld", { area: inDetail }) : inDetail;
  };
}

/** A build's day, `YYYY-MM-DD`, as "18 December 2026", the same day wherever the page is read. */
function formatBuildDate(day: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/**
 * "Map file": the map file the family's map is drawn from, with a download running or failed
 * lately. The settings are read again every few seconds while one runs, so its bar moves.
 */
export function MapFileSection({ settings }: { readonly settings: LocationSettings }) {
  const { t } = useTranslation("location");
  return (
    <Section
      title={t("adminSettings.mapFile.title")}
      description={t("adminSettings.mapFile.description")}
    >
      <Card>
        <div className="flex flex-col gap-4">
          {settings.download === null ? null : <DownloadState download={settings.download} />}
          {settings.mapFile === null ? (
            <p className="m-0 type-body text-muted-foreground">{t("adminSettings.mapFile.none")}</p>
          ) : (
            <MapFileFacts mapFile={settings.mapFile} />
          )}
        </div>
      </Card>
    </Section>
  );
}

function MapFileFacts({ mapFile }: { readonly mapFile: MapFile }) {
  const { t, i18n } = useTranslation("location");
  const describeArea = useDescribeArea();
  const formatMoment = useFormatMoment();
  return (
    <DescriptionList
      items={[
        { label: t("adminSettings.mapFile.area"), value: describeArea(mapFile.area) },
        {
          label: t("adminSettings.mapFile.size"),
          value: formatBytesToRead(mapFile.bytes, i18n.language),
        },
        {
          label: t("adminSettings.mapFile.buildDate"),
          value: formatBuildDate(mapFile.buildDate, i18n.language),
        },
        {
          label: t("adminSettings.mapFile.downloadedAt"),
          value: formatMoment(mapFile.downloadedAt),
        },
      ]}
    />
  );
}

/** The download running, with its bar, or the one that stopped, with why. */
function DownloadState({ download }: { readonly download: MapDownload }) {
  const { t, i18n } = useTranslation("location");
  const describeArea = useDescribeArea();
  const formatMoment = useFormatMoment();
  if (download.state === "failed") {
    return (
      <Alert tone="danger" title={t("adminSettings.download.failed.title")}>
        {t(`adminSettings.download.failed.${failureKeys[download.reason]}`)}{" "}
        {t("adminSettings.download.failed.when", {
          area: describeArea(download.area),
          time: formatMoment(download.failedAt),
        })}
      </Alert>
    );
  }
  const progress = t("adminSettings.download.progress", {
    done: formatBytesToRead(download.bytesDone, i18n.language),
    total: formatBytesToRead(download.bytesTotal, i18n.language),
  });
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 type-label text-foreground">
        {t("adminSettings.download.running", { area: describeArea(download.area) })}
      </p>
      <ProgressBar
        label={t("adminSettings.download.progressLabel")}
        value={download.bytesDone}
        max={download.bytesTotal}
        valueText={progress}
      />
      <p className="m-0 type-body-sm text-muted-foreground">
        {t("adminSettings.download.keepsServing", { progress })}
      </p>
    </div>
  );
}

type FailureReason = Extract<MapDownload, { state: "failed" }>["reason"];

const failureKeys: Readonly<
  Record<FailureReason, "notEnoughSpace" | "sourceUnavailable" | "sourceChanged" | "checkFailed">
> = {
  "not-enough-space": "notEnoughSpace",
  "source-unavailable": "sourceUnavailable",
  "source-changed": "sourceChanged",
  "check-failed": "checkFailed",
};

/** The words for a measure or a download the server refused. */
function mapErrorText(error: unknown, t: TFunction<"location">): string {
  switch (problemTypeOf(error)) {
    case problemTypes.forbidden:
      return t("adminSettings.forbidden");
    case problemTypes.mapSourceUnavailable:
      return t("adminSettings.download.errors.sourceUnavailable");
    case problemTypes.notEnoughSpace:
      return t("adminSettings.download.errors.notEnoughSpace");
    case problemTypes.mapDownloadRunning:
      return t("adminSettings.download.errors.running");
    case problemTypes.validationFailed:
      return t("adminSettings.download.errors.areaRefused");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}

/** Whether downloading a file of this size would eat into the upload reserve. */
function leavesTooLittle(size: MapSize): boolean {
  return size.freeBytes - size.bytes < size.reserveBytes;
}

/**
 * "Download a map": the admin picks the area, measures it to see its size and the free space, then
 * downloads it. The picker starts at the map file's area, so a refresh is Measure then Download.
 */
export function DownloadMapSection({ settings }: { readonly settings: LocationSettings }) {
  const { t, i18n } = useTranslation("location");
  const language = i18n.language;
  const measure = useMeasureLocationMap();
  const download = useDownloadLocationMap();
  const [draft, setDraft] = useState<MapAreaDraft>(() => draftOf(settings.mapFile?.area, language));
  const [checked, setChecked] = useState(false);
  const formId = useId();
  const check = checkArea(draft);
  const running = settings.download?.state === "running";

  // An edit forgets the last measure, so a size never stands beside an area it wasn't of.
  function edit(change: Partial<MapAreaDraft>) {
    setDraft((current) => ({ ...current, ...change }));
    measure.reset();
    download.reset();
  }

  function problemOf(field: AreaField): string | undefined {
    if (!checked || !("problems" in check)) return undefined;
    const problem: AreaProblem | undefined = check.problems[field];
    return problem === undefined ? undefined : t(`adminSettings.area.errors.${problem}`);
  }

  function submitMeasure(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (measure.isPending) return;
    setChecked(true);
    download.reset();
    if (!("area" in check)) return;
    measure.mutate(check.area);
  }

  function submitDownload() {
    const area = measure.variables;
    if (area === undefined) return;
    download.mutate(area, {
      onSuccess: () => {
        measure.reset();
      },
    });
  }

  const size = measure.data;
  const tooLittleSpace = size !== undefined && leavesTooLittle(size);
  const error = download.error ?? measure.error;
  const code = draft.code.trim().toUpperCase();
  const named = countryName(code, language);

  return (
    <Section
      title={t("adminSettings.download.title")}
      description={t("adminSettings.download.description")}
    >
      <Card
        footer={
          <div className="flex flex-wrap items-center justify-end gap-3">
            <Button
              type="submit"
              form={formId}
              variant={size === undefined ? "primary" : "secondary"}
              loading={measure.isPending}
            >
              {t("adminSettings.download.measure")}
            </Button>
            {size === undefined ? null : (
              <Button
                loading={download.isPending}
                disabled={running || tooLittleSpace}
                onClick={submitDownload}
              >
                {t("adminSettings.download.start")}
              </Button>
            )}
          </div>
        }
      >
        {/* A form, so Enter in a field measures the area. */}
        <form
          id={formId}
          noValidate
          onSubmit={submitMeasure}
          className="flex max-w-form min-w-0 flex-col gap-4"
        >
          <RadioGroup
            label={t("adminSettings.area.regionLabel")}
            value={draft.kind}
            onChange={(value) => {
              const kind = regionKinds.find((candidate) => candidate === value);
              if (kind !== undefined) edit({ kind, detail: defaultDetail(kind) });
            }}
            options={regionKinds.map((kind) => ({
              value: kind,
              label: t(`adminSettings.area.kinds.${kind}.label`),
              description: t(`adminSettings.area.kinds.${kind}.description`),
            }))}
          />
          {draft.kind === "box" ? (
            <>
              <FieldRow className="max-md:flex-col max-md:gap-4">
                {boxEdges.map((edge) => (
                  <Input
                    key={edge}
                    label={t(`adminSettings.area.edges.${edge}`)}
                    className="w-field-xs max-w-full"
                    inputMode="decimal"
                    autoComplete="off"
                    value={draft.box[edge]}
                    error={problemOf(edge)}
                    onChange={(event) => {
                      const box: Record<BoxEdge, string> = { ...draft.box };
                      box[edge] = event.target.value;
                      edit({ box });
                    }}
                  />
                ))}
              </FieldRow>
              <p className="m-0 type-body-sm text-muted-foreground">
                {t("adminSettings.area.boxHint")}
              </p>
            </>
          ) : null}
          {draft.kind === "country" ? (
            <Input
              label={t("adminSettings.area.countryLabel")}
              hint={
                named === undefined
                  ? t("adminSettings.area.countryHint")
                  : t("adminSettings.area.countryNamed", { country: named })
              }
              className="w-field-xs max-w-full"
              autoComplete="off"
              maxLength={2}
              value={draft.code}
              error={problemOf("code")}
              onChange={(event) => {
                edit({ code: event.target.value.toUpperCase() });
              }}
            />
          ) : null}
          {draft.kind === "none" ? null : (
            <Select
              label={t("adminSettings.area.detailLabel")}
              className="w-field-md max-w-full"
              value={draft.detail}
              options={(["zoom-12", "full"] as const).map((detail) => ({
                value: detail,
                label: t(`adminSettings.area.detailOptions.${detailKeys[detail]}`),
              }))}
              onChange={(value) => {
                if (value === "zoom-12" || value === "full") edit({ detail: value });
              }}
            />
          )}
          <Checkbox
            label={t("adminSettings.area.world")}
            description={t("adminSettings.area.worldDescription")}
            checked={draft.world}
            onChange={(world) => {
              edit({ world });
            }}
          />
          {problemOf("area") === undefined ? null : (
            <Alert tone="danger">{problemOf("area")}</Alert>
          )}
          {size === undefined ? null : <MeasuredSize size={size} />}
          {tooLittleSpace ? (
            <Alert tone="warning">{t("adminSettings.download.errors.notEnoughSpace")}</Alert>
          ) : null}
          {running ? <Alert tone="info">{t("adminSettings.download.runningNote")}</Alert> : null}
          {error === null ? null : <Alert tone="danger">{mapErrorText(error, t)}</Alert>}
        </form>
      </Card>
    </Section>
  );
}

const regionKinds: readonly RegionKind[] = ["box", "country", "none"];

/** What the measured area's file takes, beside the free space and the upload reserve. */
function MeasuredSize({ size }: { readonly size: MapSize }) {
  const { t, i18n } = useTranslation("location");
  const language = i18n.language;
  return (
    <DescriptionList
      items={[
        {
          label: t("adminSettings.download.size"),
          value: formatBytesToRead(size.bytes, language),
        },
        {
          label: t("adminSettings.download.buildDate"),
          value: formatBuildDate(size.buildDate, language),
        },
        {
          label: t("adminSettings.download.freeSpace"),
          value: formatBytesToRead(size.freeBytes, language),
        },
        {
          label: t("adminSettings.download.reserve"),
          value: formatBytesToRead(size.reserveBytes, language),
        },
      ]}
    />
  );
}
