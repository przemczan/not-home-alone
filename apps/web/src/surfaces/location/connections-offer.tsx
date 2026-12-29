import { problemTypes, type ConnectionsChoice } from "@nothomealone/contracts";
import { Alert, Button, Dialog } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSetOwnConnectionsChoice } from "../../api/location.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { FactList } from "../../shell/fact-list.tsx";
import { usePlaceNames } from "../../shell/place-names.ts";
import { useOnline } from "../../shell/use-online.ts";
import { connectionsErrorText, isToldFromPhone } from "./connections-choice.ts";
import { useNameList } from "./sharing-time.ts";

/**
 * What a yes covers, said before it is given: also what the phone sends while the member doesn't
 * share (docs/integrations/decisions/0008-places-for-connections.md#the-choice). Rendered only
 * while open.
 */
export function ConnectionsOfferDialog({
  choice,
  onClose,
}: {
  readonly choice: ConnectionsChoice;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("location");
  const nameList = useNameList();
  const placeNames = usePlaceNames();
  const online = useOnline();
  const setChoice = useSetOwnConnectionsChoice();
  // What was offered: a choice read again meanwhile doesn't change the words while they are read.
  const [offered] = useState(choice);
  const { places, connections } = offered;
  const named = { places: placeNames(places.map(({ name }) => name)) };

  let learn = t("connectionsKnow.offer.learnNoPlace");
  if (places.length === 1) learn = t("connectionsKnow.offer.learnPlace", named);
  else if (places.length > 1) learn = t("connectionsKnow.offer.learnPlaces", named);

  function errorText(error: unknown): string {
    // An earlier yes stays as it was, so "still on" would say the wrong thing.
    const isKnown =
      problemTypeOf(error) === problemTypes.sharedDevice ||
      problemTypeOf(error) === problemTypes.childWithoutControl;
    return choice.mayKnow && !isKnown
      ? t("connectionsKnow.allowFailed")
      : connectionsErrorText(error, choice, t);
  }

  async function allow() {
    try {
      await setChoice.mutateAsync(true);
    } catch {
      return; // Said in the dialog, from `setChoice.error`.
    }
    onClose();
  }

  return (
    <Dialog
      open
      title={t("connectionsKnow.offer.title")}
      closeLabel={t("connectionsKnow.offer.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("connectionsKnow.offer.notNow")}
          </Button>
          <Button loading={setChoice.isPending} disabled={!online} onClick={() => void allow()}>
            {t("connectionsKnow.allow")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <FactList
          facts={[
            {
              icon: "plug",
              title:
                connections.length === 0
                  ? t("connectionsKnow.offer.nobodyAsks")
                  : nameList(connections.map(({ name }) => name)),
              text: learn,
            },
            {
              icon: "eye-off",
              title: t("connectionsKnow.offer.alsoNotSharing"),
              text: t("connectionsKnow.offer.alsoNotSharingBody"),
            },
            {
              icon: "map-pin",
              title: t("connectionsKnow.offer.newestOnly"),
              text: t("connectionsKnow.offer.newestOnlyBody"),
            },
            {
              icon: "bell",
              title: t("connectionsKnow.offer.inSight"),
              text: t("connectionsKnow.offer.inSightBody"),
            },
          ]}
        />
        {isToldFromPhone(offered) ? null : (
          <Alert live={false}>{t("connectionsKnow.offer.openPhone")}</Alert>
        )}
        {setChoice.error === null ? null : (
          <Alert tone="danger">{errorText(setChoice.error)}</Alert>
        )}
      </div>
    </Dialog>
  );
}
