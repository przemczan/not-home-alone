import type { ConnectionsChoice, Role } from "@nothomealone/contracts";
import { Button, Switch, useToast } from "@nothomealone/design-system";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useOwnConnectionsChoice, useSetOwnConnectionsChoice } from "../../api/location.ts";
import { useOnline } from "../../shell/use-online.ts";
import { earlierYesText } from "./connections-card.tsx";
import { connectionsErrorText, isEarlierYes } from "./connections-choice.ts";
import { ConnectionsOfferDialog } from "./connections-offer.tsx";
import { PauseOwnLocation, type OwnLocation } from "./own-location.tsx";

/**
 * What pausing leaves as it is, each with its switch: the member's location for their own reminders
 * and what connections know. Each shows only if it was on when the dialog opened, and stays once
 * switched off, so it can be switched back. An earlier yes stops with the sharing, so it can be
 * allowed instead.
 */
export function PauseGoesOn({
  ownLocation,
  viewerRole,
}: {
  readonly ownLocation: OwnLocation | undefined;
  readonly viewerRole: Role;
}) {
  const { t } = useTranslation("location");
  const titleId = useId();
  const choice = useOwnConnectionsChoice().data;
  const [ownWasOn, setOwnWasOn] = useState(ownLocation?.on === true);
  const [connectionsWereOn, setConnectionsWereOn] = useState(choice?.mayKnow === true);
  if (ownLocation?.on === true && !ownWasOn) setOwnWasOn(true);
  if (choice?.mayKnow === true && !connectionsWereOn) setConnectionsWereOn(true);

  const own =
    ownLocation !== undefined && ownWasOn && (ownLocation.maySwitch || ownLocation.sendsFor > 0)
      ? ownLocation
      : undefined;
  const connections = choice !== undefined && connectionsWereOn ? choice : undefined;
  if (own === undefined && connections === undefined) return null;
  return (
    <div role="group" aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3">
      <p id={titleId} className="m-0 type-label text-foreground">
        {t("connectionsKnow.pause.title")}
      </p>
      {own === undefined ? null : <PauseOwnLocation ownLocation={own} />}
      {connections === undefined ? null : (
        <PauseConnections choice={connections} viewerRole={viewerRole} />
      )}
    </div>
  );
}

/** What pausing means for the choice: a phone sends only while something asks about a place. */
function pauseText(
  { mayKnow, connections, places }: ConnectionsChoice,
  t: TFunction<"location">,
): string {
  if (!mayKnow) return t("connectionsKnow.pause.off");
  if (connections.length === 0) return t("connectionsKnow.nobodyAsks");
  if (places.length === 0) return t("connectionsKnow.unknown.noPlace.body");
  return t("connectionsKnow.pause.body");
}

function PauseConnections({
  choice,
  viewerRole,
}: {
  readonly choice: ConnectionsChoice;
  readonly viewerRole: Role;
}) {
  const { t } = useTranslation("location");
  const toast = useToast();
  const online = useOnline();
  const setChoice = useSetOwnConnectionsChoice();
  const [offering, setOffering] = useState(false);
  const [hadAllowedAll, setHadAllowedAll] = useState(choice.withoutSharing);
  if (choice.withoutSharing && !hadAllowedAll) setHadAllowedAll(true);

  if (isEarlierYes(choice) || offering) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
          <p className="m-0 type-label text-foreground">{t("connectionsKnow.own")}</p>
          <p className="m-0 type-body-sm text-muted-foreground">{earlierYesText(viewerRole, t)}</p>
        </div>
        <Button
          variant="secondary"
          disabled={!online}
          onClick={() => {
            setOffering(true);
          }}
        >
          {t("connectionsKnow.allow")}
        </Button>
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
  return (
    <Switch
      label={t("connectionsKnow.own")}
      description={pauseText(choice, t)}
      checked={choice.mayKnow}
      disabled={setChoice.isPending || !online}
      onChange={(next) => {
        // Back on is the yes they had while the dialog was open, so it isn't offered anew. An earlier
        // yes, turned off elsewhere meanwhile, never covered this much.
        if (next && !hadAllowedAll) {
          setOffering(true);
          return;
        }
        setChoice.mutate(next, {
          onError: (error) => {
            toast.show({ tone: "danger", title: connectionsErrorText(error, choice, t) });
          },
        });
      }}
    />
  );
}
