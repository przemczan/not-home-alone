import { problemTypes } from "@nothomealone/contracts";
import type { TFunction } from "i18next";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";

export type WholeNumberProblem = "notANumber" | "tooSmall" | "tooLarge";

/** The typed whole number, or why the field refuses it. */
export function checkWholeNumber(
  text: string,
  min: number,
  max: number,
): { readonly value: number } | { readonly problem: WholeNumberProblem } {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return { problem: "notANumber" };
  const value = Number(trimmed);
  if (value < min) return { problem: "tooSmall" };
  if (value > max) return { problem: "tooLarge" };
  return { value };
}

/** What a failed save of the security settings says, in the `common` namespace. */
export function securitySaveError(error: unknown, t: TFunction): string | undefined {
  if (error === null || error === undefined) return undefined;
  switch (problemTypeOf(error)) {
    case problemTypes.forbidden:
      return t("settings.security.forbidden");
    case problemTypes.recentSignInRequired:
      return t("settings.security.confirmNeeded");
    case problemTypes.validationFailed:
      return t("settings.security.invalid");
    default:
      return t(commonErrorKey(error));
  }
}
