import type { LatestPosition, LocationMember, PositionPlaceName } from "@nothomealone/contracts";
import { cn, Icon, type IconName } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useFormatRecent } from "../../shell/format-moment.ts";
import { useFormatUntil } from "./sharing-time.ts";

/** Under this battery level the level shows in the warning colour; shown only, never an alert. */
const LOW_BATTERY_PERCENT = 15;

/** From this level up the battery shows full. */
const FULL_BATTERY_PERCENT = 80;

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * After this long without a new position a member's phone counts as stopped sending: the map
 * greys their marker and says "Last seen …". A Child's location counts as off after as long
 * (docs/location/spec.md#notifications).
 */
const STALE_AFTER_MS = 2 * HOUR_MS;

/** The same for a phone that said it stays silent until it moves, as a resting iPhone does. */
const SILENT_AT_REST_STALE_AFTER_MS = 24 * HOUR_MS;

/** Whether the member's newest position is too old to trust. */
export function isStale(
  latest: Pick<LatestPosition, "recordedAt" | "silentAtRest">,
  now: Date,
): boolean {
  const staleAfter = latest.silentAtRest === true ? SILENT_AT_REST_STALE_AFTER_MS : STALE_AFTER_MS;
  return now.getTime() - new Date(latest.recordedAt).getTime() > staleAfter;
}

/** Whether `useAgo` says the moment itself, a day or more ago, rather than how long ago it was. */
export function agoSaysTheMoment(iso: string, now: Date): boolean {
  return now.getTime() - new Date(iso).getTime() >= DAY_MS;
}

/**
 * How long ago a moment was, as the map and the Today card say it: "Just now", "3 min ago",
 * "5 h ago", then the moment itself, "Yesterday, 18:05".
 */
export function useAgo(now: Date): (iso: string) => string {
  const { t } = useTranslation("location");
  const formatRecent = useFormatRecent(now);
  return (iso) => {
    if (agoSaysTheMoment(iso, now)) return formatRecent(iso);
    const elapsed = now.getTime() - new Date(iso).getTime();
    if (elapsed < MINUTE_MS) return t("states.justNow");
    if (elapsed < HOUR_MS)
      return t("states.minutesAgo", { count: Math.floor(elapsed / MINUTE_MS) });
    return t("states.hoursAgo", { count: Math.floor(elapsed / HOUR_MS) });
  };
}

/** A position's place name: "At School", or "near Marszałkowska, Śródmieście"; none when unnamed. */
export function usePlaceNameText(): (placeName: PositionPlaceName | null) => string | undefined {
  const { t } = useTranslation("location");
  return (placeName) => {
    if (placeName === null) return undefined;
    if (placeName.kind === "place") return t("states.atPlace", { place: placeName.name });
    const near = [placeName.road, placeName.area].filter((part) => part !== null).join(", ");
    return t("states.near", { near });
  };
}

/** The line under a member's name: where they are, or what the viewer is shown instead. */
export interface MemberLine {
  readonly icon: IconName;
  readonly text: string;
  /** A Child's location off shows in the warning colour; a phone that stopped sending is muted. */
  readonly tone: "default" | "warning" | "muted";
}

/**
 * What the map, a member's card and the Today card say under a member's name: their place name,
 * "Last seen …" once their phone stopped sending, "Paused until …", "Not sharing" or "Location
 * off" (docs/location/spec.md#features).
 */
export function useMemberLine(now: Date): (member: LocationMember) => MemberLine {
  const { t } = useTranslation("location");
  const placeNameText = usePlaceNameText();
  const ago = useAgo(now);
  const formatUntil = useFormatUntil(now);
  return (member) => {
    switch (member.state) {
      case "paused":
        return {
          icon: "circle-pause",
          text:
            member.pausedUntil === undefined
              ? t("states.paused")
              : t("states.pausedUntil", { time: formatUntil(member.pausedUntil) }),
          tone: "default",
        };
      case "not-sharing":
        return { icon: "eye-off", text: t("states.notSharing"), tone: "default" };
      case "location-off":
        return { icon: "map-pin-off", text: t("states.locationOff"), tone: "warning" };
      case "sharing":
        break;
    }
    const latest = member.latest;
    if (latest === undefined) {
      return { icon: "map-pin", text: t("states.noPositionYet"), tone: "muted" };
    }
    if (isStale(latest, now)) {
      return {
        icon: "clock",
        text: t("states.lastSeen", { ago: ago(latest.recordedAt) }),
        tone: "muted",
      };
    }
    return {
      icon: "map-pin",
      text: placeNameText(latest.placeName) ?? t("states.unnamedPlace"),
      tone: "default",
    };
  };
}

/** The icon of a battery level: full, medium or low. */
function batteryIcon(percent: number): IconName {
  if (percent < LOW_BATTERY_PERCENT) return "battery-low";
  return percent < FULL_BATTERY_PERCENT ? "battery-medium" : "battery-full";
}

/** A phone's battery level with its icon, in the warning colour under 15%. */
export function BatteryLevel({
  percent,
  className,
}: {
  readonly percent: number;
  readonly className?: string;
}) {
  const { t } = useTranslation("location");
  const low = percent < LOW_BATTERY_PERCENT;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 tabular-nums",
        low ? "text-warning-foreground" : "text-muted-foreground",
        className,
      )}
    >
      <Icon name={batteryIcon(percent)} size={14} />
      <span className="sr-only">{t("states.battery")}</span>
      {t("states.batteryPercent", { percent })}
    </span>
  );
}
