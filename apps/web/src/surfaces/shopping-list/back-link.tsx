import { useTranslation } from "react-i18next";
import { BackLink as ShellBackLink } from "../../shell/back-link.tsx";
import { listsPath } from "./paths.ts";

/** Back to all the lists: the shell's 44px back button. */
export function BackLink() {
  const { t } = useTranslation("shopping-list");
  return <ShellBackLink to={listsPath} label={t("list.backToLists")} />;
}
