import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordRejections,
  problemTypes,
  type PasswordRejection,
} from "@nothomealone/contracts";
import { ApiProblem } from "../../api/client.ts";

/** What the server would say of a new password's length, checked before sending it. */
export function passwordLengthRejection(password: string): PasswordRejection | undefined {
  if (password.length < PASSWORD_MIN_LENGTH) return "too-short";
  if (password.length > PASSWORD_MAX_LENGTH) return "too-long";
  return undefined;
}

/** The reasons a `password-rejected` problem gives, or none for any other error. */
export function passwordRejectionsOf(error: unknown): PasswordRejection[] {
  if (!(error instanceof ApiProblem) || error.problem.type !== problemTypes.passwordRejected) {
    return [];
  }
  return passwordRejections.filter((reason) => error.problem.reasons?.includes(reason) === true);
}
