import { problemTypes } from "@nothomealone/contracts";
import type { TFunction } from "i18next";
import { ApiProblem } from "../../api/client.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";

function reasonsOf(error: unknown): readonly string[] {
  return error instanceof ApiProblem ? (error.problem.reasons ?? []) : [];
}

/** True when someone saved or renewed the document since the version the form started from. */
export function isChangedSince(error: unknown): boolean {
  return problemTypeOf(error) === problemTypes.documentChangedSince;
}

/** The upload the server can't read as a photo or a PDF, which its refusal names after the reason. */
export function unsupportedFileId(error: unknown): string | undefined {
  const reasons = reasonsOf(error);
  const at = reasons.indexOf("file-type-not-supported");
  return at === -1 ? undefined : reasons[at + 1];
}

/** Why a change of a document wasn't saved, in words. */
export function saveErrorText(error: unknown, t: TFunction<"documents">): string {
  if (problemTypeOf(error) === problemTypes.notFound) return t("document.goneTitle");
  if (reasonsOf(error).includes("file-not-usable")) return t("files.notUsable");
  return t(commonErrorKey(error), { ns: "common" });
}
