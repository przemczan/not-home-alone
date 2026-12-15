import { problemTypes } from "@nothomealone/contracts";
import { ApiProblem, ServerUnreachable } from "../api/client.ts";
import { PasskeysUnsupported } from "../api/passkey-ceremony.ts";

/** The problem type of an error the server answered, or undefined for any other error. */
export function problemTypeOf(error: unknown): string | undefined {
  return error instanceof ApiProblem ? error.problem.type : undefined;
}

/** The `common` key of the words for an error no form explains in its own. */
export function commonErrorKey(error: unknown): string {
  if (error instanceof ServerUnreachable) return "serverUnreachable";
  switch (problemTypeOf(error)) {
    case problemTypes.rateLimited:
      return "errors.rateLimited";
    case problemTypes.busy:
      return "errors.busy";
    case problemTypes.moduleSwitchedOff:
      return "errors.moduleSwitchedOff";
    case problemTypes.moduleRequiresModule:
      return "errors.moduleRequiresModule";
    case problemTypes.pointsNeedRewards:
      return "errors.pointsNeedRewards";
    case problemTypes.modulePermissionTooLow:
      return "errors.modulePermissionTooLow";
    case problemTypes.secondFactorEnrolmentRequired:
      return "errors.secondFactorEnrolmentRequired";
    default:
      return "errors.generic";
  }
}

/** The names a browser's passkey prompt fails with, besides the member cancelling it. */
const webAuthnErrorNames: ReadonlySet<string> = new Set([
  "ConstraintError",
  "InvalidStateError",
  "NotSupportedError",
  "SecurityError",
  "UnknownError",
]);

/**
 * The `common` key of the words for a passkey ceremony that failed: the browser can't use passkeys,
 * the passkey is already on this device, the server refused the passkey, or any other error.
 */
export function passkeyErrorKey(error: unknown): string {
  if (error instanceof PasskeysUnsupported) return "passkeys.unsupported";
  if (error instanceof ApiProblem) {
    switch (error.problem.type) {
      case problemTypes.passkeyFailed: {
        const reasons = error.problem.reasons ?? [];
        if (reasons.includes("already-added")) return "passkeys.alreadyAdded";
        if (reasons.includes("too-many-passkeys")) return "passkeys.tooMany";
        if (reasons.includes("challenge-invalid")) return "passkeys.expired";
        return "passkeys.failed";
      }
      case problemTypes.signInFailed:
      case problemTypes.secondFactorFailed:
        return "passkeys.notAccepted";
      default:
        return commonErrorKey(error);
    }
  }
  if (error instanceof Error && error.name === "InvalidStateError")
    return "passkeys.alreadyOnDevice";
  if (error instanceof Error && webAuthnErrorNames.has(error.name)) return "passkeys.browserFailed";
  return commonErrorKey(error);
}
