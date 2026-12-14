import { problemTypes } from "@nothomealone/contracts";
import type { TFunction } from "i18next";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";

/**
 * The words for an error a change to a list or its items failed with: the list was archived
 * meanwhile, the member may not do it on this list, or an error no list explains in its own.
 */
export function listErrorText(error: unknown, t: TFunction<"shopping-list">): string {
  switch (problemTypeOf(error)) {
    case problemTypes.listArchived:
      return t("errors.listArchived");
    case problemTypes.forbidden:
      return t("errors.forbidden");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}
