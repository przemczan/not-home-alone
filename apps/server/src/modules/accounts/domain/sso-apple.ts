import { createPrivateKey } from "node:crypto";
import type { AppleKey, SsoProvider, SsoProviderKind } from "./sso.ts";

/**
 * docs/accounts-and-access/decisions/0030-apple-sign-in.md: an Apple provider's team and key. The
 * server signs Apple's client secret with the key's private key, a P-256 key, which the admin gives
 * as the provider's client secret. Apple's subjects belong to the team, so its Team ID can't change
 * while sign-ins are linked; its Services ID (the client ID) can.
 */

/** Why a Sign in with Apple private key is refused, or null for a P-256 private key in PEM. */
export function applePrivateKeyRefusal(pem: string): string | null {
  let details: { readonly type: string | undefined; readonly curve: string | undefined };
  try {
    const key = createPrivateKey({ key: pem, format: "pem" });
    details = { type: key.asymmetricKeyType, curve: key.asymmetricKeyDetails?.namedCurve };
  } catch {
    return "The private key isn't a PEM private key, such as the .p8 file Apple gives.";
  }
  if (details.type !== "ec" || details.curve !== "prime256v1") {
    return "The private key isn't a P-256 key, such as the .p8 file Apple gives.";
  }
  return null;
}

/** The team and key a new provider has, or a refusal: an Apple provider's alone, with its key. */
export function appleKeyOfNewProvider(
  kind: SsoProviderKind,
  given: { readonly appleKey?: AppleKey | undefined; readonly clientSecret: string },
): { readonly appleKey: AppleKey | null } | { readonly refusal: string } {
  if (kind !== "apple") {
    return given.appleKey === undefined
      ? { appleKey: null }
      : { refusal: "Only an Apple provider has a team and key." };
  }
  if (given.appleKey === undefined) {
    return { refusal: "An Apple provider needs its Team ID and Key ID." };
  }
  const refusal = applePrivateKeyRefusal(given.clientSecret);
  return refusal === null ? { appleKey: given.appleKey } : { refusal };
}

/** What a change does to a provider's team and key. */
export type AppleKeyChange =
  | { readonly refusal: string }
  | {
      readonly appleKey: AppleKey | null;
      /** A new Team ID, which orphans the linked sign-ins' subjects. */
      readonly teamIdChanged: boolean;
      readonly keyIdChanged: boolean;
    };

/**
 * The team and key a change gives the provider, or a refusal: only an Apple provider has them, a
 * new Key ID needs its private key, and a private key given must be a P-256 one.
 */
export function appleKeyOfChange(
  provider: Pick<SsoProvider, "kind" | "appleKey">,
  change: { readonly appleKey?: AppleKey | undefined; readonly clientSecret?: string | undefined },
): AppleKeyChange {
  if (provider.kind !== "apple") {
    return change.appleKey === undefined
      ? { appleKey: provider.appleKey, teamIdChanged: false, keyIdChanged: false }
      : { refusal: "Only an Apple provider has a team and key." };
  }
  const appleKey = change.appleKey ?? provider.appleKey;
  if (appleKey === null) return { refusal: "An Apple provider needs its Team ID and Key ID." };
  const teamIdChanged = appleKey.teamId !== provider.appleKey?.teamId;
  const keyIdChanged = appleKey.keyId !== provider.appleKey?.keyId;
  if (change.clientSecret === undefined) {
    return keyIdChanged
      ? { refusal: "A new Key ID needs the new key's private key." }
      : { appleKey, teamIdChanged, keyIdChanged };
  }
  const refusal = applePrivateKeyRefusal(change.clientSecret);
  return refusal === null ? { appleKey, teamIdChanged, keyIdChanged } : { refusal };
}
