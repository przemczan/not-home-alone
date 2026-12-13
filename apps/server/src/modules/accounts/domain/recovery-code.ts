import { randomInt } from "node:crypto";

/** docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md: 10 single-use codes. */
export const RECOVERY_CODE_COUNT = 10;

const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
const GROUP_LENGTH = 5;
/** Two groups of 5 base32 characters: 50 bits each. */
const CODE_LENGTH = 2 * GROUP_LENGTH;

/** A new set of recovery codes, each `xxxxx-xxxxx` in lowercase base32, shown to the member once. */
export function newRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
}

function newRecoveryCode(): string {
  let code = "";
  for (let index = 0; index < CODE_LENGTH; index += 1) code += ALPHABET[randomInt(ALPHABET.length)];
  return `${code.slice(0, GROUP_LENGTH)}-${code.slice(GROUP_LENGTH)}`;
}

/**
 * A code as typed, the way it is stored: lowercase, with its hyphen; spaces and a missing hyphen
 * are forgiven. Null for text no recovery code could be.
 */
export function normalizeRecoveryCode(typed: string): string | null {
  const characters = typed.replace(/[\s-]/g, "").toLowerCase();
  if (characters.length !== CODE_LENGTH) return null;
  for (const character of characters) if (!ALPHABET.includes(character)) return null;
  return `${characters.slice(0, GROUP_LENGTH)}-${characters.slice(GROUP_LENGTH)}`;
}
