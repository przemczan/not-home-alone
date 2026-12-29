import {
  notificationsChangedEvent,
  type ConnectionsChoice,
  type ConnectionsUnknownReason,
  type Role,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  ErrorState,
  LoadingState,
  Switch,
  type IconName,
} from "@nothomealone/design-system";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useOwnConnectionsChoice, useSetOwnConnectionsChoice } from "../../api/location.ts";
import { ChoiceNote, ConnectionsToldNow } from "../../shell/connections/connections-told.tsx";
import { useLiveEvent } from "../../shell/live-updates-provider.tsx";
import { usePlaceNames } from "../../shell/place-names.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { useOnline } from "../../shell/use-online.ts";
import { connectionsErrorText, isEarlierYes } from "./connections-choice.ts";
import { ConnectionsOfferDialog } from "./connections-offer.tsx";
import { placesPath } from "./paths.ts";
import { useMayTickPlaces } from "./places.ts";
import { useNameList } from "./sharing-time.ts";

/**
 * "What connections know": the member's choice, off until allowed, with the ticked places, every
 * connection that asks and what they are told now, or why that is unknown
 * (docs/integrations/decisions/0008-places-for-connections.md#the-choice). A Child without control
 * sees it, and can't change it.
 */
export function ConnectionsCard({ viewerRole }: { readonly viewerRole: Role }) {
  const { t } = useTranslation("location");
  const choice = useOwnConnectionsChoice();
  // A Parent's change, a ticked place and a new connection are each told in a notification.
  useLiveEvent(notificationsChangedEvent.type, () => void choice.refetch());

  const failed = (
    <ErrorState
      title={t("connectionsKnow.loadFailed")}
      retryLabel={t("connectionsKnow.retry")}
      retrying={choice.isFetching}
      onRetry={() => void choice.refetch()}
    />
  );
  let content: ReactNode;
  if (choice.data !== undefined) {
    // What was told when it last loaded may be wrong by now, so a failed read takes its place.
    content = (
      <Choice
        choice={choice.data}
        viewerRole={viewerRole}
        notRead={choice.isError ? failed : undefined}
      />
    );
  } else if (choice.isError) {
    content = failed;
  } else {
    content = <LoadingState label={t("connectionsKnow.loading")} />;
  }
  return <Card title={t("connectionsKnow.title")}>{content}</Card>;
}

/** Which places connections learn of, and nothing beyond them. */
function learnText(
  places: readonly string[],
  placeNames: (names: readonly string[]) => string,
  t: TFunction<"location">,
): string {
  if (places.length === 0) return t("connectionsKnow.learnNoPlace");
  const named = { places: placeNames(places) };
  return places.length === 1
    ? t("connectionsKnow.learnPlace", named)
    : t("connectionsKnow.learnPlaces", named);
}

/** Who asks, and whether they are told while the member doesn't share. */
function toldText(
  { mayKnow, withoutSharing, decidedBy, connections }: ConnectionsChoice,
  nameList: (names: readonly string[]) => string,
  t: TFunction<"location">,
): string {
  if (connections.length === 0) {
    return mayKnow || decidedBy === "parent"
      ? t("connectionsKnow.nobodyAsks")
      : t("connectionsKnow.nobodyAsksOff");
  }
  const names = { names: nameList(connections.map(({ name }) => name)) };
  if (!mayKnow) return t("connectionsKnow.asking", names);
  if (decidedBy === "parent") return t("connectionsKnow.told", names);
  return withoutSharing
    ? t("connectionsKnow.toldAlways", names)
    : t("connectionsKnow.toldWhileSharing", names);
}

function Choice({
  choice,
  viewerRole,
  notRead,
}: {
  readonly choice: ConnectionsChoice;
  readonly viewerRole: Role;
  readonly notRead: ReactNode;
}) {
  const { t } = useTranslation("location");
  const nameList = useNameList();
  const placeNames = usePlaceNames();
  const online = useOnline();
  const setChoice = useSetOwnConnectionsChoice();
  const [offering, setOffering] = useState(false);
  const { mayKnow, places, connections } = choice;
  const parentDecides = choice.decidedBy === "parent";
  const learn = learnText(
    places.map(({ name }) => name),
    placeNames,
    t,
  );
  const offer = () => {
    setChoice.reset();
    setOffering(true);
  };
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Switch
        label={t("connectionsKnow.own")}
        description={`${learn} ${toldText(choice, nameList, t)}`}
        checked={mayKnow}
        disabled={parentDecides || setChoice.isPending || !online}
        onChange={(next) => {
          // A yes covers sending without sharing too, so what it covers is said first.
          if (next) offer();
          else setChoice.mutate(false);
        }}
      />
      {parentDecides ? (
        <ChoiceNote icon="lock">{t("connectionsKnow.parentDecides")}</ChoiceNote>
      ) : null}
      {online || parentDecides ? null : (
        <ChoiceNote icon="wifi-off">{t("connectionsKnow.offline")}</ChoiceNote>
      )}
      {setChoice.isError && mayKnow && !parentDecides ? (
        <Alert tone="danger">{connectionsErrorText(setChoice.error, choice, t)}</Alert>
      ) : null}
      {mayKnow
        ? (notRead ??
          (connections.length === 0 ? null : (
            <WhatIsTold choice={choice} viewerRole={viewerRole} onAllow={offer} />
          )))
        : null}
      {offering ? (
        <ConnectionsOfferDialog
          choice={choice}
          onClose={() => {
            setOffering(false);
          }}
        />
      ) : null}
    </div>
  );
}

const unknownWords = {
  "view-only": { icon: "eye", key: "viewOnly" },
  "no-app": { icon: "smartphone", key: "noApp" },
  "app-too-old": { icon: "refresh-cw", key: "appTooOld" },
  "waiting-for-phone": { icon: "smartphone", key: "waitingForPhone" },
  "location-off": { icon: "map-pin", key: "locationOff" },
  "no-recent-position": { icon: "clock", key: "noRecentPosition" },
} as const satisfies Record<
  Exclude<ConnectionsUnknownReason, "no-place-ticked" | "not-sharing">,
  { readonly icon: IconName; readonly key: string }
>;

/** What connections are told right now, or why it is `unknown`, and an earlier yes to widen. */
function WhatIsTold({
  choice,
  viewerRole,
  onAllow,
}: {
  readonly choice: ConnectionsChoice;
  readonly viewerRole: Role;
  readonly onAllow: () => void;
}) {
  const { t } = useTranslation("location");
  const online = useOnline();
  const { unknownBecause } = choice;
  if (unknownBecause === "no-place-ticked") return <NoPlaceTicked />;
  const earlierYes = isEarlierYes(choice);
  const allowButton = (label: string) =>
    earlierYes ? (
      <Button variant="secondary" disabled={!online} onClick={onAllow}>
        {label}
      </Button>
    ) : null;
  if (unknownBecause === "not-sharing") {
    return (
      <ChoiceNote
        icon="circle-help"
        title={t("connectionsKnow.unknown.notSharing.title")}
        action={allowButton(t("connectionsKnow.allow"))}
      >
        {earlierYesText(viewerRole, t)}
      </ChoiceNote>
    );
  }
  const words = unknownBecause === null ? undefined : unknownWords[unknownBecause];
  return (
    <>
      {words === undefined ? (
        <ConnectionsToldNow choice={choice} />
      ) : (
        <ChoiceNote icon={words.icon} title={t(`connectionsKnow.unknown.${words.key}.title`)}>
          {t(`connectionsKnow.unknown.${words.key}.body`)}
        </ChoiceNote>
      )}
      {earlierYes ? (
        <ChoiceNote icon="circle-help" action={allowButton(t("connectionsKnow.allowThenToo"))}>
          {t("connectionsKnow.unknownWhenNotSharing")}
        </ChoiceNote>
      ) : null}
    </>
  );
}

/** What an earlier yes covers: a Child's may have been a Parent's, so it isn't called theirs. */
export function earlierYesText(viewerRole: Role, t: TFunction<"location">): string {
  return viewerRole === "child"
    ? t("connectionsKnow.earlierYesChild")
    : t("connectionsKnow.earlierYes");
}

function NoPlaceTicked() {
  const { t } = useTranslation("location");
  const mayTick = useMayTickPlaces();
  const body = t("connectionsKnow.unknown.noPlace.body");
  return (
    <ChoiceNote
      icon="map-pin"
      title={t("connectionsKnow.unknown.noPlace.title")}
      action={
        mayTick ? (
          <RouterButtonLink to={placesPath} variant="secondary">
            {t("connectionsKnow.unknown.noPlace.choose")}
          </RouterButtonLink>
        ) : null
      }
    >
      {mayTick ? body : `${body} ${t("connectionsKnow.unknown.noPlace.parentChooses")}`}
    </ChoiceNote>
  );
}
