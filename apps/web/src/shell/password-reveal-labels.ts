import type { PasswordRevealLabels } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";

/** PasswordInput's show/hide button names in the page's language. */
export function usePasswordRevealLabels(): PasswordRevealLabels {
  const { t } = useTranslation();
  return { show: t("passwordReveal.show"), hide: t("passwordReveal.hide") };
}
