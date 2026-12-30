import type { LocationState } from "@nothomealone/contracts";
import { Card, cn, Icon, SegmentedControl, type IconName } from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChoiceNote } from "../../shell/connections/connections-told.tsx";
import { usesKey, type OwnLocation } from "./location-switch.ts";
import { useNoPhoneSends } from "./no-phone-sends.ts";
import { useFormatUntil, useNameList } from "./sharing-time.ts";

function isLocationState(value: string): value is LocationState {
  return value === "on" || value === "paused" || value === "off";
}

const looks = {
  on: { icon: "map-pin", tone: "bg-success-subtle text-success-foreground" },
  paused: { icon: "circle-pause", tone: "bg-warning-subtle text-warning-foreground" },
  off: { icon: "eye-off", tone: "bg-neutral-subtle text-neutral-foreground" },
} as const satisfies Record<LocationState, { readonly icon: IconName; readonly tone: string }>;

/** The card's icon in its tone, its title and what it means, over the switch and its notes. */
function StateLayout({
  icon,
  tone,
  title,
  body,
  children,
}: {
  readonly icon: IconName;
  readonly tone: string;
  readonly title: string;
  readonly body: string;
  readonly children?: ReactNode;
}) {
  return (
    <Card>
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className={cn("grid size-10 flex-none place-items-center rounded-full", tone)}
          >
            <Icon name={icon} size={20} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="m-0 type-body font-semibold text-foreground wrap-anywhere">{title}</h2>
            <p className="m-0 type-body-sm text-muted-foreground">{body}</p>
          </div>
        </div>
        {children}
      </div>
    </Card>
  );
}

/** For a member who may only view Location: nothing of theirs is sent, so there is no switch. */
export function ViewOnlyCard() {
  const { t } = useTranslation("location");
  return (
    <StateLayout
      {...looks.off}
      title={t("sharing.status.viewOnly")}
      body={t("sharing.status.viewOnlyBody")}
    />
  );
}

/**
 * The member's location switch, with what it is used for now or what waits for it
 * (docs/location/decisions/0012-one-location-switch.md#what-each-state-allows). A Child without
 * control reads that it is always on.
 */
export function StateCard({
  ownLocation,
  onChange,
}: {
  readonly ownLocation: OwnLocation;
  /** Asked for another state; the switch stays until it is saved. */
  readonly onChange: (state: LocationState) => void;
}) {
  const { t } = useTranslation("location");
  const nameList = useNameList();
  const { state, pausedUntil, withoutControl, seeingIds, uses, now, namesOf } = ownLocation;
  const formatUntil = useFormatUntil(now);
  const noPhoneSends = useNoPhoneSends(ownLocation);
  const someoneSees = seeingIds.length > 0;
  const people = { names: nameList(namesOf(seeingIds)), count: seeingIds.length };
  const key = usesKey(uses);
  const reminders = { count: uses.reminders };

  const noPhoneNote = noPhoneSends ? (
    <ChoiceNote icon="triangle-alert" title={t("locationSwitch.noPhone.title")}>
      {t("locationSwitch.noPhone.body")}
    </ChoiceNote>
  ) : null;

  if (withoutControl) {
    return (
      <StateLayout
        icon="map-pin"
        tone="bg-brand-subtle text-brand-subtle-foreground"
        title={t("locationSwitch.alwaysOn")}
        body={
          someoneSees
            ? t("locationSwitch.childBody", people)
            : t("locationSwitch.integrations.childDecided")
        }
      >
        {noPhoneNote}
      </StateLayout>
    );
  }

  function onBody(): string {
    if (someoneSees && noPhoneSends) return t("locationSwitch.maySeeYou", people);
    if (someoneSees) {
      return [
        t("locationSwitch.seeYou", people),
        ...(key === undefined ? [] : [t(`locationSwitch.alsoUsed.${key}`, reminders)]),
        t("locationSwitch.phoneSends"),
      ].join(" ");
    }
    if (key === undefined) {
      return `${t("locationSwitch.nobodySees")} ${t("locationSwitch.nothingNeedsIt")}`;
    }
    return [
      t("locationSwitch.nobodySees"),
      t(`locationSwitch.used.${key}`, reminders),
      ...(noPhoneSends ? [] : [t("locationSwitch.phoneSends")]),
    ].join(" ");
  }

  let title = t("locationSwitch.on");
  let body: string;
  if (pausedUntil !== null) {
    const time = formatUntil(pausedUntil);
    title = t("locationSwitch.pausedUntil", { time });
    body = someoneSees
      ? t("locationSwitch.pausedBody", { ...people, time })
      : t("locationSwitch.pausedBodyNobody");
  } else if (state === "off") {
    title = t("locationSwitch.off");
    body = someoneSees ? t("locationSwitch.offBody", people) : t("locationSwitch.offBodyNobody");
  } else {
    body = onBody();
  }

  return (
    <StateLayout {...looks[state]} title={title} body={body}>
      <SegmentedControl
        aria-label={t("yourLocation.title")}
        className="w-full *:flex-1 *:justify-center max-sm:*:px-1.5"
        value={state}
        onChange={(value) => {
          if (isLocationState(value)) onChange(value);
        }}
        options={[
          { value: "on", label: t("yourLocation.modeOn") },
          // A pause ends by turning on, so from Off it would turn on without asking who sees the
          // member.
          ...(state === "off" ? [] : [{ value: "paused", label: t("yourLocation.modePaused") }]),
          { value: "off", label: t("yourLocation.modeOff") },
        ]}
      />
      {noPhoneNote}
      {state === "on" || key === undefined ? null : (
        <ChoiceNote icon="clock" title={t(`locationSwitch.waiting.${key}`, reminders)}>
          {state === "off"
            ? t("locationSwitch.waiting.afterOff")
            : t("locationSwitch.waiting.afterPause")}
        </ChoiceNote>
      )}
    </StateLayout>
  );
}
