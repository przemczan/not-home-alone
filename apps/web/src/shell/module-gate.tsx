import { Link, Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useModules } from "../api/modules.ts";
import { commonErrorKey } from "./errors.ts";
import { moduleAccess, type WebSurface } from "./surfaces.ts";

/**
 * Opens a surface's routes only while the member may use its module; otherwise says why, in
 * place of the page, rather than leading elsewhere.
 */
export function ModuleGate({ surface }: { readonly surface: WebSurface }) {
  const { t } = useTranslation();
  const modules = useModules();

  if (modules.isError) return <p role="alert">{t(commonErrorKey(modules.error))}</p>;
  if (!modules.isSuccess) return null;
  const access = moduleAccess(surface.key, modules.data.modules);
  if (access === "switched-off") return <SwitchedOff name={t(surface.navLabelKey)} />;
  if (access === "not-available") return <NotAvailable />;
  return <Outlet />;
}

function SwitchedOff({ name }: { readonly name: string }) {
  const { t } = useTranslation();
  return (
    <>
      <h1>{t("modules.switchedOff.title", { module: name })}</h1>
      <p>{t("modules.switchedOff.body")}</p>
      <Link to="/">{t("notFound.backHome")}</Link>
    </>
  );
}

/** In place of a page the member may not see: a module they have none on, or an admin's screen. */
export function NotAvailable() {
  const { t } = useTranslation();
  return (
    <>
      <h1>{t("modules.notAvailable.title")}</h1>
      <p>{t("modules.notAvailable.body")}</p>
      <Link to="/">{t("notFound.backHome")}</Link>
    </>
  );
}
