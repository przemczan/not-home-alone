import type { ConnectionsChoice } from "@nothomealone/contracts";
import { useTranslation } from "react-i18next";
import { usePlaceNames } from "../../shell/place-names.ts";
import { useNameList } from "./sharing-time.ts";

/** The words for what integrations learn of the member, and who they are. */
export function useIntegrationsWords(): {
  /** The ticked places only, named, or that none is ticked yet. */
  readonly learn: (choice: ConnectionsChoice) => string;
  /** Who is told, or who is connected while the choice is off. */
  readonly who: (choice: ConnectionsChoice) => string;
} {
  const { t } = useTranslation("location");
  const placeNames = usePlaceNames();
  const nameList = useNameList();
  return {
    learn({ places }) {
      if (places.length === 0) return t("locationSwitch.integrations.learnNoPlace");
      const named = { places: placeNames(places.map(({ name }) => name)) };
      return places.length === 1
        ? t("locationSwitch.integrations.learnPlace", named)
        : t("locationSwitch.integrations.learnPlaces", named);
    },
    who({ mayKnow, connections }) {
      const names = { names: nameList(connections.map(({ name }) => name)) };
      return mayKnow
        ? t("locationSwitch.integrations.told", names)
        : t("locationSwitch.integrations.connected", names);
    },
  };
}
