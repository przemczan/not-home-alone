import type { SignInMethods } from "@nothomealone/contracts";
import { Card, ErrorState, LoadingState } from "@nothomealone/design-system";
import type { ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { useOwnSignInMethods } from "../../../api/sign-in-methods.ts";
import { AccountLayout } from "../account-layout.tsx";
import { AuthenticatorAppsSection } from "./authenticator-apps-section.tsx";
import { LinkedSignInsSection } from "./linked-sign-ins-section.tsx";
import { PasskeysSection } from "./passkeys-section.tsx";
import { PasswordSection } from "./password-section.tsx";
import { RecoveryCodesSection } from "./recovery-codes-section.tsx";

/** A section of the page, given the member's methods. */
type SignInMethodsSection = ComponentType<{ readonly methods: SignInMethods }>;

/** The page's sections, in order: the ways of signing in, then the second factors. */
const sections: readonly (readonly [key: string, Section: SignInMethodsSection])[] = [
  ["password", PasswordSection],
  ["passkeys", PasskeysSection],
  ["linked-sign-ins", LinkedSignInsSection],
  ["authenticator-apps", AuthenticatorAppsSection],
  ["recovery-codes", RecoveryCodesSection],
];

/**
 * Account › Sign-in methods: how the member signs in and their second factors, one card each.
 * Every change asks them to confirm it's them first when they haven't signed in recently (the
 * shell's confirm dialog).
 */
export function SignInMethodsPage() {
  const { t } = useTranslation("accounts");
  const methods = useOwnSignInMethods();
  const loadFailed = methods.isError ? (
    <ErrorState
      title={t("signInMethods.loadFailed")}
      retryLabel={t("signInMethods.tryAgain")}
      retrying={methods.isFetching}
      onRetry={() => {
        void methods.refetch();
      }}
    />
  ) : null;
  return (
    <AccountLayout current="sign-in-methods" intro={t("signInMethods.intro")}>
      {methods.data === undefined ? (
        <Card>{loadFailed ?? <LoadingState label={t("signInMethods.loading")} rows={3} />}</Card>
      ) : (
        <>
          {/* A failed refetch after a change keeps the sections, whose dialogs may be showing
              new recovery codes, and shows the failure above them. */}
          {loadFailed === null ? null : <Card>{loadFailed}</Card>}
          {sections.map(([key, Section]) => (
            <Section key={key} methods={methods.data} />
          ))}
        </>
      )}
    </AccountLayout>
  );
}
