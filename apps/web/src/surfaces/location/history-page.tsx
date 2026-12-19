import { problemTypes, type HistoryDays } from "@nothomealone/contracts";
import {
  Alert,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  PageHeader,
  PageLayout,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocationHistory, useLocationSharing } from "../../api/location.ts";
import { useMembers } from "../../api/members.ts";
import { BackLink } from "../../shell/back-link.tsx";
import { problemTypeOf } from "../../shell/errors.ts";
import { localDay } from "../../shell/format-moment.ts";
import { memberName } from "../../shell/member-name.ts";
import { RouterIconButtonLink } from "../../shell/router-button-link.tsx";
import { FamilyMap } from "./family-map.tsx";
import { timelineOf, type TimelineEntry } from "./history-timeline.ts";
import { LocationSplit } from "./map-page.tsx";
import type { MapMarker, MapPath } from "./map-view.ts";
import { historyHref, mapPath } from "./paths.ts";
import { useClock } from "./use-clock.ts";

/** Local midnight of a `YYYY-MM-DD` day, `days` days on. */
function midnightOf(day: string, days = 0): Date {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return new Date(year, month - 1, date + days);
}

/** The day picker's label: "Today, 19 December", "Yesterday, 18 December", "Wednesday, 16 December". */
function dayLabel(day: string, today: string, language: string, t: TFunction<"location">): string {
  const midnight = midnightOf(day);
  const sameYear = midnight.getFullYear() === midnightOf(today).getFullYear();
  const date = new Intl.DateTimeFormat(language, {
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(midnight);
  if (day === today) return t("history.today", { date });
  if (day === localDay(midnightOf(today, -1))) return t("history.yesterday", { date });
  return new Intl.DateTimeFormat(language, {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(midnight);
}

/**
 * Day before and Day after, around the day shown. Never past today, nor before the oldest day the
 * family keeps once it is known; keeping only the newest position leaves today alone.
 */
function DayPicker({
  memberId,
  day,
  today,
  historyDays,
}: {
  readonly memberId: string;
  readonly day: string;
  readonly today: string;
  readonly historyDays: HistoryDays | undefined;
}) {
  const { t, i18n } = useTranslation("location");
  const before = localDay(midnightOf(day, -1));
  const after = localDay(midnightOf(day, 1));
  const oldest = historyDays === undefined ? undefined : localDay(midnightOf(today, -historyDays));
  const canGoBack = oldest === undefined || before >= oldest;
  const canGoOn = after <= today;
  return (
    <div className="flex items-center gap-2">
      {canGoBack ? (
        <RouterIconButtonLink
          // The href, which carries the day, wins over `to`, which the types ask for.
          to={historyHref(memberId)}
          href={historyHref(memberId, before)}
          label={t("history.dayBefore")}
          icon={<Icon name="chevron-left" size={20} />}
        />
      ) : (
        <IconButton
          disabled
          label={t("history.dayBefore")}
          icon={<Icon name="chevron-left" size={20} />}
        />
      )}
      <h2 className="m-0 min-w-0 flex-1 truncate text-center type-card-title" aria-live="polite">
        {dayLabel(day, today, i18n.language, t)}
      </h2>
      {canGoOn ? (
        <RouterIconButtonLink
          to={historyHref(memberId)}
          // Today is the history without a day.
          href={after === today ? historyHref(memberId) : historyHref(memberId, after)}
          label={t("history.dayAfter")}
          icon={<Icon name="chevron-right" size={20} />}
        />
      ) : (
        <IconButton
          disabled
          label={t("history.dayAfter")}
          icon={<Icon name="chevron-right" size={20} />}
        />
      )}
    </div>
  );
}

/** The timeline's lines, newest first: a time in bold and what happened, or a gap. */
function Timeline({
  entries,
  isToday,
}: {
  readonly entries: readonly TimelineEntry[];
  readonly isToday: boolean;
}) {
  const { t, i18n } = useTranslation("location");
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });
  const at = (iso: string): string => time.format(new Date(iso));
  const labels = {
    newest: t("history.newest"),
    first: isToday ? t("history.firstToday") : t("history.first"),
    stopped: t("history.stopped"),
    "moving-again": t("history.movingAgain"),
  } as const;
  return (
    <ol aria-label={t("history.timeline")} className="m-0 list-none p-0">
      {entries.map((entry) =>
        entry.kind === "gap" ? (
          <li
            key={`gap-${entry.from}`}
            className="my-1 flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-2 type-body-sm text-muted-foreground"
          >
            <Icon name="eye-off" size={14} className="flex-none" />
            {t("history.gap", { from: at(entry.from), to: at(entry.to) })}
          </li>
        ) : (
          <li key={`${entry.kind}-${entry.at}`} className="flex items-baseline gap-3 py-2">
            <time dateTime={entry.at} className="w-14 flex-none font-semibold tabular-nums">
              {at(entry.at)}
            </time>
            <span>{labels[entry.kind]}</span>
          </li>
        ),
      )}
    </ol>
  );
}

/**
 * A member's history (1.4): their path on a day picked within what the family keeps, with its
 * times, and on the map in their colour. Only times they shared with the caller are there; the
 * page says so.
 */
export function HistoryPage({
  memberId,
  day: dayAsked,
}: {
  readonly memberId: string;
  readonly day?: string | undefined;
}) {
  const { t } = useTranslation("location");
  const now = useClock();
  const today = localDay(now);
  const day = dayAsked ?? today;
  const historyDays = useLocationSharing().data?.historyDays;
  const members = useMembers();
  const member = members.data?.members.find((candidate) => candidate.id === memberId);
  const name = member === undefined ? undefined : memberName(member, t);

  const history = useLocationHistory(
    memberId,
    midnightOf(day).toISOString(),
    midnightOf(day, 1).toISOString(),
  );
  const positions = history.data?.positions ?? [];
  const newest = positions.at(-1);

  const markers: readonly MapMarker[] =
    member === undefined || newest === undefined
      ? []
      : [
          {
            id: member.id,
            name: name ?? member.displayName,
            colour: member.colour,
            avatarUrl: member.avatarUrl ?? undefined,
            longitude: newest.longitude,
            latitude: newest.latitude,
            accuracyM: newest.accuracyM,
          },
        ];
  const path: MapPath | undefined =
    member === undefined
      ? undefined
      : {
          colour: member.colour,
          coordinates: positions.map(
            (position) => [position.longitude, position.latitude] as const,
          ),
        };

  let timeline: ReactNode;
  if (history.isPending) {
    timeline = <LoadingState label={t("history.loading")} />;
  } else if (history.isError) {
    timeline =
      problemTypeOf(history.error) === problemTypes.notSharedWithYou ? (
        <Alert tone="neutral">
          {name === undefined ? t("history.notSharedUnnamed") : t("history.notShared", { name })}
        </Alert>
      ) : (
        <ErrorState
          title={t("history.loadFailed")}
          onRetry={() => void history.refetch()}
          retryLabel={t("settings.states.tryAgain", { ns: "common" })}
          retrying={history.isFetching}
        />
      );
  } else if (positions.length === 0) {
    timeline = <p className="m-0 py-2 text-muted-foreground">{t("history.none")}</p>;
  } else {
    timeline = <Timeline entries={timelineOf(positions)} isToday={day === today} />;
  }

  return (
    <PageLayout fill>
      <div className="flex-none px-4 pt-4 pb-3 md:px-page md:pt-page md:pb-4 lg:p-0 lg:pb-4">
        <PageHeader
          back={<BackLink to={mapPath} label={t("history.backToMap")} />}
          title={name === undefined ? t("history.titleUnknown") : t("history.title", { name })}
        />
      </div>
      <LocationSplit
        pane={
          <div className="flex flex-col gap-3 p-4">
            <DayPicker memberId={memberId} day={day} today={today} historyDays={historyDays} />
            {historyDays !== undefined && (
              <p className="m-0 type-body-sm text-muted-foreground">
                {historyDays === 0
                  ? t("history.keptNewestOnly")
                  : t("history.kept", { count: historyDays })}
              </p>
            )}
            {timeline}
            {name !== undefined && (
              <p className="m-0 flex gap-2 border-0 border-t border-solid border-border pt-3 type-body-sm text-muted-foreground">
                <Icon name="eye-off" size={16} className="mt-0.5 flex-none" />
                {t("history.footNote", { name })}
              </p>
            )}
          </div>
        }
        map={<FamilyMap markers={markers} path={path} frameKey={day} selectedId={memberId} />}
      />
    </PageLayout>
  );
}
