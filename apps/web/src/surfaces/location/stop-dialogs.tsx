import { Alert, Button, FormDialog, Icon, Input, RadioGroup } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FactList, type Fact } from "../../shell/fact-list.tsx";
import { usesKey, type OwnLocation } from "./location-switch.ts";
import { sharingErrorText } from "./sharing-dialogs.tsx";
import {
  defaultTimeOfDay,
  HOUR_MS,
  nextTimeOfDay,
  TIME_OF_DAY_PATTERN,
  useFormatUntil,
  useNameList,
} from "./sharing-time.ts";

/** What a pause or turning off stops, and how to hide from the family only. */
interface StopDialogProps {
  readonly ownLocation: OwnLocation;
  /** Closes the dialog and goes to "Who sees you". */
  readonly onShowPeople: () => void;
  readonly onClose: () => void;
}

/** What stops, only what applies; until a time as text, or until location is turned on again. */
function WhatStops({
  ownLocation: { seeingIds, uses, usesWhen, namesOf },
  until,
  onShowPeople,
}: Pick<StopDialogProps, "ownLocation" | "onShowPeople"> & {
  readonly until: string | undefined;
}) {
  const { t } = useTranslation("location");
  const nameList = useNameList();
  const people = { names: nameList(namesOf(seeingIds)), count: seeingIds.length };
  const reminders = { count: uses.reminders };
  const facts: Fact[] = [
    ...(seeingIds.length === 0
      ? []
      : [
          {
            icon: "users",
            title:
              until === undefined
                ? t("locationSwitch.stops.peopleOff", people)
                : t("locationSwitch.stops.peoplePaused", { ...people, time: until }),
            text: t("locationSwitch.stops.peopleBody"),
          } as const,
        ]),
    ...(uses.reminders === 0
      ? []
      : [
          {
            icon: "bell",
            title: t("locationSwitch.stops.reminders", reminders),
            text:
              until === undefined
                ? t("locationSwitch.stops.remindersOff", reminders)
                : t("locationSwitch.stops.remindersPaused", reminders),
          } as const,
        ]),
    ...(uses.integrations
      ? [
          {
            icon: "plug",
            title: t("locationSwitch.stops.integrations"),
            text: t("locationSwitch.stops.integrationsBody"),
          } as const,
        ]
      : []),
  ];
  if (facts.length === 0) return null;
  const usesLeft = usesKey(usesWhen(false));
  // With an older yes, integrations stop as well once nobody sees the member.
  const restGoesOn = usesLeft !== undefined && usesLeft === usesKey(uses);
  return (
    <>
      <div className="flex min-w-0 flex-col gap-3">
        <h3 className="m-0 type-label text-foreground">
          {until === undefined
            ? t("locationSwitch.stops.whatStops")
            : t("locationSwitch.stops.untilThen")}
        </h3>
        <FactList facts={facts} />
      </div>
      {seeingIds.length > 0 && restGoesOn ? (
        <Alert
          live={false}
          title={t("locationSwitch.stops.onlyHide")}
          action={
            <Button variant="secondary" onClick={onShowPeople}>
              {t("yourLocation.whoSees")}
            </Button>
          }
        >
          {t("locationSwitch.stops.onlyHideBody")}
        </Alert>
      ) : null}
    </>
  );
}

type PauseLength = "hour" | "time";

function isPauseLength(value: string): value is PauseLength {
  return value === "hour" || value === "time";
}

/**
 * Pauses the member's location for an hour or until a time they set; it turns on again by itself
 * then. Rendered only while open.
 */
export function PauseDialog({
  ownLocation,
  onPause,
  onShowPeople,
  onClose,
}: StopDialogProps & {
  /** Pauses until the moment; the dialog closes once it resolves and shows a rejection. */
  readonly onPause: (until: Date) => Promise<unknown>;
}) {
  const { t } = useTranslation("location");
  // The moment the dialog opened, which its labels count from.
  const [now] = useState(() => new Date());
  const formatUntil = useFormatUntil(now);
  const [length, setLength] = useState<PauseLength>("hour");
  const [time, setTime] = useState(() => defaultTimeOfDay(now));
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);

  const timeValid = TIME_OF_DAY_PATTERN.test(time);
  const inAnHour = new Date(now.getTime() + HOUR_MS);
  const untilFrom = (from: Date): Date | undefined =>
    length === "hour"
      ? new Date(from.getTime() + HOUR_MS)
      : timeValid
        ? nextTimeOfDay(time, from)
        : undefined;
  const until = untilFrom(now);

  function submit() {
    setChecked(true);
    // Counted from now, not from when the dialog opened: a time that passed meanwhile is tomorrow's.
    const pauseUntil = untilFrom(new Date());
    if (pauseUntil === undefined) return;
    setPending(true);
    setError(undefined);
    onPause(pauseUntil).then(onClose, (failure: unknown) => {
      setPending(false);
      setError(failure);
    });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("locationSwitch.pause.title")}
      description={t("locationSwitch.pause.body")}
      primary={{
        label:
          until === undefined
            ? t("sharing.pause")
            : t("locationSwitch.pause.confirm", { time: formatUntil(until) }),
        loading: pending,
      }}
      cancelLabel={t("sharing.pauseDialog.cancel")}
      closeLabel={t("sharing.pauseDialog.close")}
      error={error === undefined ? null : <Alert tone="danger">{sharingErrorText(error, t)}</Alert>}
      onSubmit={submit}
    >
      <RadioGroup
        variant="card"
        label={t("sharing.pauseDialog.length")}
        value={length}
        onChange={(picked) => {
          if (isPauseLength(picked)) setLength(picked);
        }}
        options={[
          {
            value: "hour",
            label: t("sharing.pauseDialog.hour"),
            description: t("sharing.pauseDialog.hourUntil", { time: formatUntil(inAnHour) }),
          },
          { value: "time", label: t("sharing.pauseDialog.untilTime") },
        ]}
      />
      {length === "time" ? (
        <Input
          type="time"
          label={t("sharing.pauseDialog.time")}
          value={time}
          className="w-field-xs"
          iconLeft={<Icon name="clock" size={16} />}
          onChange={(event) => {
            setTime(event.target.value);
          }}
          error={checked && !timeValid ? t("sharing.pauseDialog.invalidTime") : undefined}
        />
      ) : null}
      <WhatStops
        ownLocation={ownLocation}
        until={formatUntil(until ?? inAnHour)}
        onShowPeople={onShowPeople}
      />
    </FormDialog>
  );
}

/** Turns location off, once it is said what stops besides who sees the member. */
export function TurnOffDialog({
  ownLocation,
  onTurnOff,
  onShowPeople,
  onClose,
}: StopDialogProps & {
  /** Turns it off; the dialog closes once it resolves and shows a rejection. */
  readonly onTurnOff: () => Promise<unknown>;
}) {
  const { t } = useTranslation("location");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("locationSwitch.turnOff.title")}
      description={t("locationSwitch.turnOff.body")}
      primary={{ label: t("locationSwitch.turnOff.confirm"), loading: pending }}
      cancelLabel={t("locationSwitch.turnOff.cancel")}
      closeLabel={t("locationSwitch.turnOn.close")}
      error={error === undefined ? null : <Alert tone="danger">{sharingErrorText(error, t)}</Alert>}
      onSubmit={() => {
        setPending(true);
        setError(undefined);
        onTurnOff().then(onClose, (failure: unknown) => {
          setPending(false);
          setError(failure);
        });
      }}
    >
      <WhatStops ownLocation={ownLocation} until={undefined} onShowPeople={onShowPeople} />
    </FormDialog>
  );
}
