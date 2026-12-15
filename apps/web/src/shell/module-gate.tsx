import {
  Card,
  ErrorState,
  Icon,
  LoadingState,
  PageHeader,
  PageLayout,
} from "@nothomealone/design-system";
import { Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useSession } from "../api/session.ts";
import { useModules } from "../api/modules.ts";
import { actsAsAdmin } from "./acts-as-admin.ts";
import { commonErrorKey } from "./errors.ts";
import { PageMessage } from "./page-message.tsx";
import { RouterButtonLink } from "./router-button-link.tsx";
import { moduleAccess, type WebSurface } from "./surfaces.ts";

/** Settings › Modules, where an admin switches a module on. */
const modulesSettingsPath = "/settings/modules";

/**
 * Opens a surface's routes only while the member may use its module; otherwise says why, in
 * place of the page, rather than leading elsewhere.
 */
export function ModuleGate({ surface }: { readonly surface: WebSurface }) {
  const { t } = useTranslation();
  const modules = useModules();
  const name = t(surface.navLabelKey);

  // Its data, not its success: the modules kept in the offline copy open the surface offline,
  // though reading them again failed.
  if (modules.data === undefined) {
    // Under the module's name, so the h1 is already where the page puts its own.
    return (
      <PageLayout>
        <PageHeader title={name} />
        {modules.isError ? (
          <ErrorState
            title={t("modules.loadFailed")}
            description={t(commonErrorKey(modules.error))}
            retryLabel={t("settings.states.tryAgain")}
            retrying={modules.isFetching}
            onRetry={() => {
              void modules.refetch();
            }}
          />
        ) : (
          <Card padding="none">
            <LoadingState label={t("modules.loading")} slowMessage={t("settings.states.slow")} />
          </Card>
        )}
      </PageLayout>
    );
  }
  const access = moduleAccess(surface.key, modules.data.modules);
  if (access === "switched-off") return <SwitchedOff name={name} />;
  if (access === "not-available") return <NotAvailable />;
  return <Outlet />;
}

/** A module switched off: its name as the page's, and for an admin the way to switch it on. */
function SwitchedOff({ name }: { readonly name: string }) {
  const { t } = useTranslation();
  const session = useSession();
  const admin = session.data?.signedIn === true && actsAsAdmin(session.data.member);
  return (
    <PageMessage
      title={name}
      icon="power"
      heading={t("modules.switchedOff.title", { module: name })}
      body={t("modules.switchedOff.body")}
      action={admin ? <OpenModulesLink /> : undefined}
    />
  );
}

/** "Open Modules": an admin's way to Settings › Modules, where a module is switched on. */
export function OpenModulesLink() {
  const { t } = useTranslation();
  return (
    <RouterButtonLink
      to={modulesSettingsPath}
      variant="primary"
      iconLeft={<Icon name="sliders-horizontal" size={14} />}
    >
      {t("modules.openModules")}
    </RouterButtonLink>
  );
}

/** In place of a page the member may not see: a module they have none on, or an admin's screen. */
export function NotAvailable() {
  const { t } = useTranslation();
  return (
    <PageMessage
      title={t("modules.notAvailable.title")}
      icon="lock"
      heading={t("modules.notAvailable.heading")}
      body={t("modules.notAvailable.body")}
    />
  );
}
