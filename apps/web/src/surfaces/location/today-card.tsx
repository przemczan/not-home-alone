import type { LocationMember, Member } from "@nothomealone/contracts";
import { Avatar, cn, Icon } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useLocationMembers } from "../../api/location.ts";
import { useMembers } from "../../api/members.ts";
import { memberName } from "../../shell/member-name.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import type { TodayCardProps } from "../../shell/surfaces.ts";
import {
  TodayCardFrame,
  TodayCardList,
  TodayCardRow,
  todayCardState,
} from "../../shell/today-card.tsx";
import { BatteryLevel, isStale, useAgo, useMemberLine } from "./member-location.tsx";
import { mapPath, memberOnMapHref, sharingPath } from "./paths.ts";
import { useClock } from "./use-clock.ts";

/** How many members the card shows; the rest are on the map, one link away. */
const SHOWN_MEMBERS = 5;

/**
 * Location on Today, "Who is where" (docs/modules/spec.md#today-cards): each member who shares with the
 * viewer, with where they are, how long ago and their battery, paused members too, each row
 * opening the map at them. Nobody sharing invites the viewer to share their own location.
 */
export function LocationTodayCard({ module }: TodayCardProps) {
  const { t } = useTranslation("location");
  const locations = useLocationMembers();
  const members = useMembers();
  const now = useClock();
  const shown = whoIsWhere(locations.data?.members ?? []);
  const hidden = shown.length - SHOWN_MEMBERS;
  // The names come from the family's members, so the card waits for both.
  const failed = locations.isError ? locations : members;
  const hasData = locations.data !== undefined && members.data !== undefined;
  return (
    <TodayCardFrame
      module={module}
      title={t("today.title")}
      state={todayCardState(
        { isError: locations.isError || members.isError },
        hasData,
        shown.length === 0,
      )}
      error={failed.error}
      onRetry={() => {
        if (locations.isError) void locations.refetch();
        if (members.isError) void members.refetch();
      }}
      retrying={locations.isFetching || members.isFetching}
      emptyIcon="map-pin"
      emptyTitle={t("today.emptyTitle")}
      emptyDescription={t("today.emptyBody")}
      emptyAction={
        <RouterButtonLink to={sharingPath} variant="secondary">
          {t("today.share")}
        </RouterButtonLink>
      }
      footer={hidden > 0 ? { label: t("today.more", { count: hidden }), href: mapPath } : undefined}
    >
      <TodayCardList label={t("today.title")}>
        {shown.slice(0, SHOWN_MEMBERS).map((location) => (
          <MemberRow
            key={location.memberId}
            location={location}
            member={members.data?.members.find((member) => member.id === location.memberId)}
            now={now}
          />
        ))}
      </TodayCardList>
    </TodayCardFrame>
  );
}

/**
 * The members the card lists: everyone who shares with the viewer, paused included, but not those
 * who don't share with them, nor the viewer. Those on the map come first, the newest position
 * first, then the paused ones.
 */
function whoIsWhere(members: readonly LocationMember[]): readonly LocationMember[] {
  return members
    .filter((member) => !member.isYou && member.state !== "not-sharing")
    .toSorted((a, b) => rank(a) - rank(b) || recordedAt(b) - recordedAt(a));
}

/** When the member's newest position was taken, as a number to sort by; 0 for none yet. */
function recordedAt(member: LocationMember): number {
  return member.latest === undefined ? 0 : new Date(member.latest.recordedAt).getTime();
}

/** On the map first, then the paused. */
function rank(member: LocationMember): number {
  return member.state === "paused" ? 1 : 0;
}

/**
 * One member's row: their avatar and name, where they are, then how long ago and their battery; a
 * paused member shows the pause icon there instead. A stale position says "Last seen …" in its
 * line, so the time isn't said twice.
 */
function MemberRow({
  location,
  member,
  now,
}: {
  readonly location: LocationMember;
  readonly member: Member | undefined;
  readonly now: Date;
}) {
  const { t } = useTranslation("location");
  const memberLine = useMemberLine(now);
  const ago = useAgo(now);
  const line = memberLine(location);
  const name = member === undefined ? t("today.unknownMember") : memberName(member, t);
  const latest = location.latest;
  const paused = location.state === "paused";
  const agoText =
    !paused && latest !== undefined && !isStale(latest, now) ? ago(latest.recordedAt) : undefined;
  const battery = paused ? null : (latest?.batteryPercent ?? null);
  return (
    <TodayCardRow
      href={memberOnMapHref(location.memberId)}
      leading={
        <Avatar
          size="md"
          name={member?.displayName ?? name}
          {...(member === undefined ? {} : { color: member.colour })}
          {...(member?.avatarUrl == null ? {} : { src: member.avatarUrl })}
        />
      }
      title={name}
      subLine={
        <span
          className={cn(
            "inline-flex min-w-0 items-center gap-1",
            line.tone === "warning" && "text-warning-foreground",
          )}
        >
          <Icon name={line.icon} size={14} className="flex-none" />
          {line.text}
        </span>
      }
      trailing={
        paused ? (
          <Icon name="circle-pause" size={20} className="flex-none text-muted-foreground" />
        ) : agoText !== undefined || battery !== null ? (
          <span className="flex flex-none flex-col items-end gap-1 type-body-sm">
            {agoText === undefined ? null : (
              <span className="text-muted-foreground">{agoText}</span>
            )}
            {battery === null ? null : <BatteryLevel percent={battery} />}
          </span>
        ) : null
      }
    />
  );
}
