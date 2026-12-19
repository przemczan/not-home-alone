import { Avatar, Badge, EmptyState, Icon, cn } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useFormatRecent } from "../../shell/format-moment.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { isOnMap, type LocationPeople, type LocationPerson } from "./location-people.ts";
import {
  BatteryLevel,
  isStale,
  useAgo,
  useMemberLine,
  type MemberLine,
} from "./member-location.tsx";
import { mapPath, memberOnMapHref, sharingPath } from "./paths.ts";

/** The member line's colour: a Child's location off in the warning colour, a silent phone muted. */
export const lineToneClass: Record<MemberLine["tone"], string> = {
  default: "text-muted-foreground",
  warning: "text-warning-foreground",
  muted: "text-subtle-foreground",
};

/**
 * A member's row: avatar, name, where they are or what the caller is shown instead, and for those
 * on the map how long ago and their battery. A Child whose location is off, or a phone that stopped
 * sending, shows the time of the last position rather than how long ago (2.1).
 */
function MemberRow({ person, now }: { readonly person: LocationPerson; readonly now: Date }) {
  const memberLine = useMemberLine(now);
  const ago = useAgo(now);
  const formatRecent = useFormatRecent(now);
  const line = memberLine(person.location);
  const { state, latest } = person.location;
  const onMap = isOnMap(person);
  const off = state === "location-off";
  return (
    <li>
      <Link
        // The href, which carries the search, wins over `to`, which the types ask for.
        to={mapPath}
        href={memberOnMapHref(person.location.memberId)}
        className="flex items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-muted focus-visible:bg-muted"
      >
        <Avatar
          name={person.name}
          color={person.colour}
          size="lg"
          className={cn(!onMap && "opacity-60")}
          {...(person.avatarUrl === undefined ? {} : { src: person.avatarUrl })}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{person.name}</span>
          <span className={cn("flex items-center gap-1 type-body-sm", lineToneClass[line.tone])}>
            <Icon name={line.icon} size={14} className="flex-none" />
            <span className="truncate">{line.text}</span>
          </span>
        </span>
        {onMap && latest !== undefined && (
          <span className="flex flex-none flex-col items-end gap-0.5 type-body-sm text-muted-foreground">
            <time dateTime={latest.recordedAt}>
              {off || isStale(latest, now)
                ? formatRecent(latest.recordedAt)
                : ago(latest.recordedAt)}
            </time>
            {!off && latest.batteryPercent !== null && (
              <BatteryLevel percent={latest.batteryPercent} />
            )}
          </span>
        )}
      </Link>
    </li>
  );
}

/** The pane's head: "Sharing with you", with how many are on the map. */
export function PaneHeading({
  id,
  count,
  back,
}: {
  readonly id: string;
  readonly count?: number | undefined;
  readonly back?: ReactNode;
}) {
  const { t } = useTranslation("location");
  return (
    <div className="flex min-h-14 items-center gap-2 px-4 py-2">
      {back}
      <h2 id={id} className="m-0 type-section-title">
        {t("map.sharingWithYou")}
      </h2>
      {count !== undefined && count > 0 && (
        <Badge>
          <span aria-hidden="true">{count}</span>
          <span className="sr-only">{t("map.onMap", { count })}</span>
        </Badge>
      )}
    </div>
  );
}

/**
 * Everyone on the caller's map, newest first, then those paused or not sharing under "Not on the
 * map" (1.1, 2.1); an invitation to share when nobody shares with the caller yet (2.3).
 */
export function MemberList({
  people,
  now,
}: {
  readonly people: LocationPeople;
  readonly now: Date;
}) {
  const { t } = useTranslation("location");
  const headingId = "location-sharing-with-you";
  const notOnMapId = "location-not-on-map";
  if (people.sharing.length === 0 && people.notOnMap.length === 0) {
    return (
      <section aria-labelledby={headingId}>
        <PaneHeading id={headingId} />
        <EmptyState
          icon="users"
          title={t("map.empty.title")}
          description={t("map.empty.body")}
          action={
            <RouterButtonLink to={sharingPath} variant="secondary">
              {t("map.empty.share")}
            </RouterButtonLink>
          }
        />
      </section>
    );
  }
  return (
    <section aria-labelledby={headingId}>
      <PaneHeading id={headingId} count={people.sharing.filter(isOnMap).length} />
      {people.sharing.length > 0 && (
        <ul aria-labelledby={headingId} className="m-0 list-none p-0">
          {people.sharing.map((person) => (
            <MemberRow key={person.location.memberId} person={person} now={now} />
          ))}
        </ul>
      )}
      {people.notOnMap.length > 0 && (
        <>
          <h3 id={notOnMapId} className="m-0 px-4 pt-4 pb-1 type-overline text-subtle-foreground">
            {t("map.notOnMap")}
          </h3>
          <ul aria-labelledby={notOnMapId} className="m-0 list-none p-0">
            {people.notOnMap.map((person) => (
              <MemberRow key={person.location.memberId} person={person} now={now} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
