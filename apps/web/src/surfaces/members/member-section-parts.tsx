import { problemTypes } from "@nothomealone/contracts";
import type { TFunction } from "i18next";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";

/** The words for a failed action: why the server refused it, or the common words for an error. */
export function actionError(error: Error | null, t: TFunction<"accounts">): string | undefined {
  if (error === null) return undefined;
  switch (problemTypeOf(error)) {
    case problemTypes.recentSignInRequired:
      return t("member.errors.confirmNeeded");
    case problemTypes.lastAdmin:
      return t("member.errors.lastAdmin");
    case problemTypes.forbidden:
      return t("member.errors.forbidden");
    case problemTypes.notFound:
      return t("member.errors.notFound");
    case problemTypes.moduleNotFound:
      return t("member.errors.moduleNotFound");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}
