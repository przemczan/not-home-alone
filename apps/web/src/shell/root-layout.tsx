import { Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useInstance } from "../api/instance.ts";
import { useLanguage } from "./i18n.ts";

export function RootLayout() {
  const { t } = useTranslation();
  const instance = useInstance();
  useLanguage(instance.data?.defaultLanguage);

  return (
    <>
      <header className="shell-header">{t("appName")}</header>
      <main className="shell-main">
        {instance.isError ? <p role="alert">{t("serverUnreachable")}</p> : null}
        {instance.isSuccess ? <Outlet /> : null}
      </main>
    </>
  );
}
