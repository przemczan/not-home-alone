import { useTranslation } from "react-i18next";

/** The most places a sentence names; of more, it names this many and counts the others. */
const NAMED_PLACES = 3;

/**
 * Places in one sentence, their names as they were typed, so they follow a colon or stand alone:
 * "Home, School", "Home, School, Grandma's and 9 more".
 */
export function usePlaceNames(): (names: readonly string[]) => string {
  const { t } = useTranslation("location");
  return (names) => {
    const named = names.slice(0, NAMED_PLACES).join(", ");
    const others = names.length - NAMED_PLACES;
    return others > 0 ? t("places.andMore", { names: named, count: others }) : named;
  };
}
