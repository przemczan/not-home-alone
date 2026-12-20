import { problemTypes, type SsoProviderKind } from "@nothomealone/contracts";
import type { TFunction } from "i18next";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";

/**
 * What a refused change of the providers says, in the `common` namespace. The issuer's, the client
 * ID's and the Team ID's own errors show on their fields instead: see `isFieldError`. An Apple
 * provider's refused values are most likely its private key, which the server checks.
 */
export function providerWriteError(
  error: unknown,
  t: TFunction,
  kind?: SsoProviderKind,
): string | undefined {
  if (error === null || error === undefined) return undefined;
  switch (problemTypeOf(error)) {
    case problemTypes.forbidden:
      return t("settings.sso.forbidden");
    case problemTypes.recentSignInRequired:
      return t("settings.sso.confirmNeeded");
    case problemTypes.validationFailed:
      return kind === "apple" ? t("settings.sso.invalidApple") : t("settings.sso.invalid");
    case problemTypes.ssoProviderInUse:
      return t("settings.sso.inUse");
    default:
      return t(commonErrorKey(error));
  }
}

/**
 * Whether the server refused the issuer (a Microsoft provider's choice of accounts), the client ID
 * or an Apple provider's Team ID itself, which its field then says.
 */
export function isFieldError(error: unknown): boolean {
  const type = problemTypeOf(error);
  return (
    type === problemTypes.ssoDiscoveryFailed ||
    type === problemTypes.ssoIssuerLocked ||
    type === problemTypes.ssoClientIdLocked ||
    type === problemTypes.ssoTeamIdLocked
  );
}

/** What the issuer field says of a refused issuer, naming the discovery document to check. */
export function issuerWriteError(error: unknown, issuer: string, t: TFunction): string | undefined {
  switch (problemTypeOf(error)) {
    case problemTypes.ssoDiscoveryFailed:
      // The document sits under the issuer's path, so a trailing slash would double up.
      return t("settings.sso.discoveryFailed", { issuer: issuer.trim().replace(/\/+$/, "") });
    case problemTypes.ssoIssuerLocked:
      return t("settings.sso.issuerLocked");
    default:
      return undefined;
  }
}

/** What a Microsoft provider's choice of accounts says when the server kept its issuer. */
export function accountsWriteError(error: unknown, t: TFunction): string | undefined {
  return problemTypeOf(error) === problemTypes.ssoIssuerLocked
    ? t("settings.sso.accountsLocked")
    : undefined;
}

/** What the client ID field says when the server kept a Facebook or Microsoft client ID. */
export function clientIdWriteError(error: unknown, t: TFunction): string | undefined {
  return problemTypeOf(error) === problemTypes.ssoClientIdLocked
    ? t("settings.sso.clientIdLocked")
    : undefined;
}

/** What the Team ID field says when the server kept an Apple provider's Team ID. */
export function teamIdWriteError(error: unknown, t: TFunction): string | undefined {
  return problemTypeOf(error) === problemTypes.ssoTeamIdLocked
    ? t("settings.sso.teamIdLocked")
    : undefined;
}
