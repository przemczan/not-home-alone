import { breachedPasswords } from "./breached-passwords.ts";

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 256;

export type PasswordRejection = "too-short" | "too-long" | "breached" | "unchanged";

/**
 * Why a new password is refused, if at all (docs/accounts-and-access/spec.md, Sign-in): 12–256
 * characters, as JavaScript counts them, no composition rules, and not on the breached list.
 */
export function passwordRejections(password: string): PasswordRejection[] {
  if (password.length < PASSWORD_MIN_LENGTH) return ["too-short"];
  if (password.length > PASSWORD_MAX_LENGTH) return ["too-long"];
  return breachedPasswords.has(password) ? ["breached"] : [];
}
