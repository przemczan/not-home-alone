import { problemTypes } from "@nothomealone/contracts";
import { ApiProblem, ServerUnreachable } from "../api/client.ts";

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
    case problemTypes.modulePermissionTooLow:
      return "errors.modulePermissionTooLow";
    case problemTypes.secondFactorEnrolmentRequired:
      return "errors.secondFactorEnrolmentRequired";
    default:
      return "errors.generic";
  }
}
