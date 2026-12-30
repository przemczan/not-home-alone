import {
  notificationsChangedEvent,
  problemTypes,
  type ConnectionsChoice,
} from "@nothomealone/contracts";
import { Alert, Button, ErrorState, Switch } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useOwnConnectionsChoice, useSetOwnConnectionsChoice } from "../../api/location.ts";
import { ChoiceNote, ConnectionsToldNow } from "../../shell/connections/connections-told.tsx";
import { problemTypeOf } from "../../shell/errors.ts";
import { useLiveEvent } from "../../shell/live-updates-provider.tsx";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { useOnline } from "../../shell/use-online.ts";
import { useIntegrationsWords } from "./integrations-words.ts";
import { coversNobody, type OwnLocation } from "./location-switch.ts";
import { useNoPhoneSends } from "./no-phone-sends.ts";
import { placesPath } from "./paths.ts";
import { useMayTickPlaces } from "./places.ts";

interface IntegrationsRowProps {
  readonly ownLocation: OwnLocation;
  /** Asks to turn location on, which saves the choice with it. */
  readonly onTurnOn: () => void;
}

/**
 * "Share with integrations", the last option under "Who sees you", only while something connected
 * asks for it (docs/location/decisions/0012-one-location-switch.md#integrations). A Child without
 * control sees it, and can't change it.
 */
export function IntegrationsRow(props: IntegrationsRowProps) {
  const { t } = useTranslation("location");
  const choice = useOwnConnectionsChoice();
  // A Parent's change, a ticked place and a new connection are each told in a notification.
  useLiveEvent(notificationsChangedEvent.type, () => void choice.refetch());

  // What was told when it last loaded may be wrong by now, so a failed read takes its place.
  if (choice.isError) {
    return (
      <ErrorState
        title={t("locationSwitch.integrations.loadFailed")}
        retryLabel={t("connectionsKnow.retry")}
        retrying={choice.isFetching}
        onRetry={() => void choice.refetch()}
      />
    );
  }
  if (choice.data === undefined || choice.data.connections.length === 0) return null;
  return choice.data.decidedBy === "parent" ? (
    <DecidedByParent choice={choice.data} ownLocation={props.ownLocation} />
  ) : (
    <OwnChoice choice={choice.data} {...props} />
  );
}

/** What they learn and who they are, and who can tick the first place for a member who can't. */
function useDescription({ mayTick }: { readonly mayTick: boolean }) {
  const { t } = useTranslation("location");
  const words = useIntegrationsWords();
  return (choice: ConnectionsChoice): string =>
    [
      words.learn(choice),
      ...(choice.places.length === 0 && !mayTick
        ? [t("locationSwitch.integrations.parentChooses")]
        : []),
      words.who(choice),
    ].join(" ");
}

interface ToldProps {
  readonly choice: ConnectionsChoice;
  readonly ownLocation: OwnLocation;
}

function DecidedByParent({ choice, ownLocation }: ToldProps) {
  const { t } = useTranslation("location");
  const describe = useDescription({ mayTick: false });
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Switch
        label={t("locationSwitch.integrations.childLabel")}
        description={describe(choice)}
        checked={choice.mayKnow}
        disabled
      />
      <ChoiceNote icon="lock">{t("locationSwitch.integrations.childDecided")}</ChoiceNote>
      {choice.mayKnow ? <WhatIsTold choice={choice} ownLocation={ownLocation} /> : null}
    </div>
  );
}

function choiceErrorText(
  error: unknown,
  { mayKnow }: ConnectionsChoice,
  t: TFunction<"location">,
): string {
  switch (problemTypeOf(error)) {
    case problemTypes.sharedDevice:
      return t("connectionsKnow.sharedDevice");
    case problemTypes.childWithoutControl:
      return t("connectionsKnow.parentDecides");
    default:
      return mayKnow ? t("connectionsKnow.stillOn") : t("connectionsKnow.stillOff");
  }
}

function OwnChoice({
  choice,
  ownLocation,
  onTurnOn,
}: IntegrationsRowProps & { readonly choice: ConnectionsChoice }) {
  const { t } = useTranslation("location");
  const online = useOnline();
  const mayTick = useMayTickPlaces();
  const describe = useDescription({ mayTick });
  const setChoice = useSetOwnConnectionsChoice();
  const { mayKnow, places } = choice;
  const { state, seeingIds } = ownLocation;
  const allow = () => {
    setChoice.reset();
    if (state === "off") onTurnOn();
    else setChoice.mutate(true);
  };
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Switch
        label={t("locationSwitch.integrations.label")}
        description={describe(choice)}
        checked={mayKnow}
        disabled={setChoice.isPending || !online}
        onChange={(next) => {
          if (next) allow();
          else setChoice.mutate(false);
        }}
      />
      {online ? null : <ChoiceNote icon="wifi-off">{t("connectionsKnow.offline")}</ChoiceNote>}
      {setChoice.isError ? (
        <Alert tone="danger">{choiceErrorText(setChoice.error, choice, t)}</Alert>
      ) : null}
      {places.length === 0 && mayTick ? (
        <ChoiceNote
          icon="map-pin"
          action={
            <RouterButtonLink to={placesPath} variant="secondary">
              {t("locationSwitch.integrations.choosePlaces")}
            </RouterButtonLink>
          }
        >
          {t("locationSwitch.integrations.tickPlaces")}
        </ChoiceNote>
      ) : null}
      {mayKnow && !coversNobody(choice) ? (
        <ChoiceNote
          icon="circle-help"
          action={
            <Button variant="secondary" disabled={!online || setChoice.isPending} onClick={allow}>
              {t("locationSwitch.integrations.allowToo")}
            </Button>
          }
        >
          {state === "on" && seeingIds.length === 0
            ? t("locationSwitch.integrations.olderYesNow")
            : t("locationSwitch.integrations.olderYes")}
        </ChoiceNote>
      ) : null}
      {mayKnow && state === "on" ? <WhatIsTold choice={choice} ownLocation={ownLocation} /> : null}
    </div>
  );
}

/** What integrations are told right now, or what on the phone makes it `unknown`. */
function WhatIsTold({ choice, ownLocation }: ToldProps) {
  const { t } = useTranslation("location");
  const noPhoneSends = useNoPhoneSends(ownLocation);
  switch (choice.unknownBecause) {
    case null:
      return <ConnectionsToldNow choice={choice} />;
    case "app-too-old":
      return (
        <ChoiceNote icon="refresh-cw" title={t("connectionsKnow.unknown.appTooOld.title")}>
          {t("locationSwitch.integrations.appTooOld")}
        </ChoiceNote>
      );
    case "location-off":
      return (
        <ChoiceNote icon="map-pin" title={t("connectionsKnow.unknown.locationOff.title")}>
          {t("connectionsKnow.unknown.locationOff.body")}
        </ChoiceNote>
      );
    case "no-recent-position":
      // The note under the switch says it already, and what to do.
      return noPhoneSends ? null : (
        <ChoiceNote icon="clock" title={t("connectionsKnow.unknown.noRecentPosition.title")}>
          {t("connectionsKnow.unknown.noRecentPosition.body")}
        </ChoiceNote>
      );
    // The others are said by the switch, the description or the note about an older yes.
    default:
      return null;
  }
}
