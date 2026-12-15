import { Alert, PageHeader, PageLayout } from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../api/session.ts";
import { actsAsAdmin } from "./acts-as-admin.ts";
import { NotAvailable } from "./module-gate.tsx";
import { RouterButtonLink } from "./router-button-link.tsx";
import { SaveRecoveryCodes } from "./second-factor/save-recovery-codes.tsx";

/** The path of Account › Sign-in methods, where an admin adds their passkey or authenticator app. */
export const signInMethodsPath = "/account/sign-in-methods";

/** Every Settings page's path starts so; each is an admin's page. */
export const settingsPathPrefix = "/settings/";

/**
 * An admin's page: shown to a member who acts as an admin; to an admin without a second factor,
 * the way to add one, or to one without recovery codes, their codes to save; to anyone else, that
 * it isn't available.
 */
export function AdminGate({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation();
  const session = useSession();
  const member = session.data?.signedIn === true ? session.data.member : undefined;
  if (member !== undefined && actsAsAdmin(member)) return children;
  if (member?.isAdmin !== true) return <NotAvailable />;
  if (member.recoveryCodesRequired) {
    return (
      <PageLayout width="narrow">
        <PageHeader
          title={t("recoveryCodesPrompt.title")}
          description={t("recoveryCodesPrompt.body")}
        />
        <SaveRecoveryCodes />
      </PageLayout>
    );
  }
  return (
    <PageLayout width="narrow">
      <PageHeader
        title={t("secondFactorPrompt.title")}
        description={t("secondFactorPrompt.body")}
      />
      <div>
        <RouterButtonLink to={signInMethodsPath} variant="primary">
          {t("secondFactorPrompt.action")}
        </RouterButtonLink>
      </div>
    </PageLayout>
  );
}

/**
 * Under every page's header while the member is an admin without a second factor, or without
 * recovery codes: they act as a Parent until they add a passkey or an authenticator app, or save
 * their codes, in Account › Sign-in methods. root-layout gives it to the pages as their PageNotice,
 * so it never moves the page's title.
 */
export function SecondFactorBanner({
  recoveryCodesRequired,
}: {
  readonly recoveryCodesRequired: boolean;
}) {
  const { t } = useTranslation();
  const prompt = recoveryCodesRequired ? "recoveryCodesPrompt" : "secondFactorPrompt";
  return (
    <Alert
      tone="warning"
      title={t(`${prompt}.bannerTitle`)}
      action={
        <RouterButtonLink to={signInMethodsPath} variant="secondary">
          {t(`${prompt}.action`)}
        </RouterButtonLink>
      }
    >
      {t(`${prompt}.body`)}
    </Alert>
  );
}
