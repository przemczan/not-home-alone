import { Alert } from "@nothomealone/design-system";
import { Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useModules } from "../api/modules.ts";
import { commonErrorKey } from "./errors.ts";
import { PageMessage } from "./page-message.tsx";
import { moduleAccess, type WebSurface } from "./surfaces.ts";

/**
 * Opens a surface's routes only while the member may use its module; otherwise says why, in
 * place of the page, rather than leading elsewhere.
 */
export function ModuleGate({ surface }: { readonly surface: WebSurface }) {
  const { t } = useTranslation();
  const modules = useModules();

  // Its data, not its success: the modules kept in the offline copy open the surface offline,
  // though reading them again failed.
  if (modules.data === undefined) {
    return modules.isError ? <Alert tone="danger">{t(commonErrorKey(modules.error))}</Alert> : null;
  }
  const access = moduleAccess(surface.key, modules.data.modules);
  if (access === "switched-off") return <SwitchedOff name={t(surface.navLabelKey)} />;
  if (access === "not-available") return <NotAvailable />;
  return <Outlet />;
}

function SwitchedOff({ name }: { readonly name: string }) {
  const { t } = useTranslation();
  return (
    <PageMessage
      title={t("modules.switchedOff.title", { module: name })}
      body={t("modules.switchedOff.body")}
    />
  );
}

/** In place of a page the member may not see: a module they have none on, or an admin's screen. */
export function NotAvailable() {
  const { t } = useTranslation();
  return (
    <PageMessage title={t("modules.notAvailable.title")} body={t("modules.notAvailable.body")} />
  );
}
