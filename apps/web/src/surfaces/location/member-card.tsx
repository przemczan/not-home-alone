import type { HistoryDays } from "@nothomealone/contracts";
import { Alert, Avatar, Button, Icon, cn } from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useFormatRecent } from "../../shell/format-moment.ts";
import { RouterButtonLink, RouterIconButtonLink } from "../../shell/router-button-link.tsx";
import type { LocationPerson } from "./location-people.ts";
import { lineToneClass, PaneHeading } from "./member-list.tsx";
import {
  agoSaysTheMoment,
  BatteryLevel,
  isStale,
  useAgo,
  useMemberLine,
  usePlaceNameText,
  type MemberLine,
} from "./member-location.tsx";
import { historyHref, mapPath } from "./paths.ts";
import type { LocateNow } from "./use-locate-now.ts";

/** One of the card's facts: a small label over its value. */
function Fact({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="type-caption text-muted-foreground">{label}</dt>
      <dd className="m-0 font-semibold">{children}</dd>
    </div>
  );
}

/**
 * A member's location card, in place of the list (1.2): where they are, how long ago and when,
 * their accuracy and battery, and their history. For a Child whose location is off, a warning
 * saying so instead of the facts (2.2).
 */
export function MemberCard({
  person,
  now,
  historyDays,
  locate,
}: {
  readonly person: LocationPerson;
  readonly now: Date;
  readonly historyDays: HistoryDays | undefined;
  readonly locate: LocateNow;
}) {
  const { t, i18n } = useTranslation("location");
  const memberLine = useMemberLine(now);
  const placeNameText = usePlaceNameText();
  const ago = useAgo(now);
  const formatRecent = useFormatRecent(now);
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });
  const metres = new Intl.NumberFormat(i18n.language, {
    style: "unit",
    unit: "meter",
    maximumFractionDigits: 0,
  });

  const { name } = person;
  const { state, latest, memberId } = person.location;
  const off = state === "location-off";
  const sharesNow = state === "sharing" || off;
  const shown = sharesNow ? latest : undefined;
  const phase = locate.phaseOf(memberId, latest?.recordedAt);
  const failure = locate.failureOf(memberId);
  const headingId = "location-member-card";

  return (
    <section aria-labelledby={headingId}>
      <PaneHeading
        id={headingId}
        back={
          <RouterIconButtonLink
            to={mapPath}
            label={t("map.card.back")}
            icon={<Icon name="arrow-left" size={20} />}
          />
        }
      />
      <div className="flex flex-col gap-4 px-4 pb-4">
        <div className="flex items-center gap-3">
          <Avatar
            name={name}
            color={person.colour}
            size="xl"
            {...(person.avatarUrl === undefined ? {} : { src: person.avatarUrl })}
          />
          <h3 className="m-0 min-w-0 truncate type-card-title">{name}</h3>
        </div>

        {off && (
          <Alert tone="warning" title={t("map.card.off.title", { name })}>
            {t("map.card.off.body", { name })}
            {latest !== undefined &&
              ` ${t("map.card.off.lastSeen", { time: formatRecent(latest.recordedAt) })}`}
          </Alert>
        )}

        {shown === undefined ? (
          <MemberLineText line={memberLine(person.location)} />
        ) : (
          <div>
            <p className="m-0 flex items-center gap-2 font-semibold">
              <Icon name="map-pin" size={20} className="flex-none" />
              {placeNameText(shown.placeName) ?? t("states.unnamedPlace")}
            </p>
            <p className="m-0 mt-1 type-body-sm text-muted-foreground">
              {agoSaysTheMoment(shown.recordedAt, now)
                ? t("states.lastSeen", { ago: ago(shown.recordedAt) })
                : t(off || isStale(shown, now) ? "map.card.lastSeen" : "map.card.updated", {
                    ago: ago(shown.recordedAt),
                    time: time.format(new Date(shown.recordedAt)),
                  })}
            </p>
          </div>
        )}

        {shown !== undefined && !off && (
          <dl className="m-0 grid grid-cols-3 gap-3 rounded-md border border-solid border-border p-3">
            <Fact label={t("map.card.accuracy")}>{metres.format(shown.accuracyM)}</Fact>
            {shown.batteryPercent !== null && (
              <Fact label={t("map.card.battery")}>
                <BatteryLevel percent={shown.batteryPercent} className="text-foreground" />
              </Fact>
            )}
            {historyDays !== undefined && (
              <Fact label={t("map.card.history")}>
                {historyDays === 0
                  ? t("map.card.newestOnly")
                  : t("map.card.historyDays", { count: historyDays })}
              </Fact>
            )}
          </dl>
        )}

        {sharesNow && (
          <div className="flex flex-wrap gap-2">
            {/* Kept with the location off too: the phone may answer once it is back (design 2.2). */}
            <Button
              loading={phase === "locating"}
              iconLeft={<Icon name="locate-fixed" size={14} />}
              onClick={() => {
                locate.locate(memberId, latest?.recordedAt);
              }}
            >
              {t(
                phase === "locating"
                  ? "locate.locating"
                  : phase === "no-answer"
                    ? "locate.again"
                    : "locate.action",
              )}
            </Button>
            <RouterButtonLink
              to={historyHref(memberId)}
              variant="secondary"
              iconLeft={<Icon name="history" size={14} />}
            >
              {t("map.card.openHistory")}
            </RouterButtonLink>
          </div>
        )}

        {phase === "locating" && (
          <p role="status" className="m-0 type-body-sm text-muted-foreground">
            {t("locate.asking", { name })}
          </p>
        )}
        {phase === "no-answer" && (
          <Alert tone="warning" title={t("locate.noAnswer.title")}>
            {latest === undefined
              ? t("locate.noAnswer.bodyNeverSeen", { name })
              : t("locate.noAnswer.body", {
                  name,
                  ago: ago(latest.recordedAt),
                  time: time.format(new Date(latest.recordedAt)),
                })}
            <span className="mt-1 block">{t("locate.noAnswer.note")}</span>
          </Alert>
        )}
        {failure !== undefined && <Alert tone="warning" title={t(`locate.${failure}`, { name })} />}

        {shown !== undefined && !off && (
          <p className="m-0 flex gap-2 type-body-sm text-muted-foreground">
            <Icon name="info" size={16} className="mt-0.5 flex-none" />
            {t("map.card.accuracyNote")}
          </p>
        )}
      </div>
    </section>
  );
}

/** What the caller is shown of a member who isn't on the map: "Paused until …", "Not sharing". */
function MemberLineText({ line }: { readonly line: MemberLine }) {
  return (
    <p className={cn("m-0 flex items-center gap-2", lineToneClass[line.tone])}>
      <Icon name={line.icon} size={20} className="flex-none" />
      {line.text}
    </p>
  );
}
