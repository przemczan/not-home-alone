import type { SsoLink } from "@nothomealone/contracts";
import { Badge } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";

/**
 * A linked sign-in's provider, the email it showed, when it was linked and last used, and a note
 * while its provider is disabled, as Account › Sign-in methods and a managed member's page show it.
 */
export function LinkDetails({
  link,
  format,
}: {
  readonly link: SsoLink;
  readonly format: (iso: string) => string;
}) {
  const { t } = useTranslation("accounts");
  return (
    <span className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="type-body font-semibold break-words text-foreground">
          {link.providerName}
        </span>
        {link.providerEnabled ? null : (
          <Badge tone="warning" size="sm">
            {t("signInMethods.linked.providerDisabled")}
          </Badge>
        )}
      </span>
      {link.email === null ? null : (
        <span className="type-body-sm break-words text-muted-foreground">{link.email}</span>
      )}
      <span className="type-body-sm text-subtle-foreground">
        {t("signInMethods.linked.linkedAt", { moment: format(link.createdAt) })}
        {" · "}
        {link.lastUsedAt === null
          ? t("signInMethods.authenticatorApps.neverUsed")
          : t("signInMethods.authenticatorApps.lastUsedAt", { moment: format(link.lastUsedAt) })}
      </span>
      {link.providerEnabled ? null : (
        <span className="type-body-sm break-words text-subtle-foreground">
          {t("signInMethods.linked.providerDisabledNote")}
        </span>
      )}
    </span>
  );
}
