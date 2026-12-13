import { problemTypes } from "@nothomealone/contracts";
import type { TFunction } from "i18next";
import { commonErrorKey, problemTypeOf } from "../../../shell/errors.ts";

/** What to say when a change of the member's sign-in methods is refused. */
export function writeErrorOf(error: Error, t: TFunction<"accounts">): string {
  switch (problemTypeOf(error)) {
    case problemTypes.recentSignInRequired:
      return t("signInMethods.confirmNeeded");
    case problemTypes.lastSecondFactor:
      return t("signInMethods.authenticatorApps.lastForAdmin");
    case problemTypes.lastSignInMethod:
      return t("signInMethods.password.onlyMethod");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}

/** A moment as "12 Dec 2026, 10:00", in the page's language. */
export function momentFormatter(language: string): (iso: string) => string {
  const format = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" });
  return (iso) => format.format(new Date(iso));
}
