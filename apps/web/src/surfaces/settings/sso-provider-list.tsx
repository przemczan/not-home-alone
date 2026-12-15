import type { SsoProvider } from "@nothomealone/contracts";
import { Badge, Button } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { SsoProviderLogo } from "./sso-provider-logo.tsx";

interface SsoProviderListProps {
  readonly providers: readonly SsoProvider[];
  readonly onEdit: (provider: SsoProvider) => void;
}

/**
 * The providers, one row each: the logo, the name with whether it is enabled, the kind and how
 * many sign-ins are linked, and one Edit button. Turning one off and removing it happen in the
 * dialog, so the row keeps room for the name on a phone.
 */
export function SsoProviderList({ providers, onEdit }: SsoProviderListProps) {
  const { t } = useTranslation();
  return (
    <ul aria-label={t("settings.sso.title")} className="m-0 flex list-none flex-col p-0">
      {providers.map((provider) => (
        <li
          key={provider.id}
          className="flex min-h-17 min-w-0 items-center gap-3 border-b border-solid border-border py-2.5 pr-2 pl-3 last:border-b-0"
        >
          <SsoProviderLogo kind={provider.kind} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="type-body font-semibold break-words text-foreground">
                {provider.name}
              </span>
              <Badge size="sm" dot tone={provider.enabled ? "success" : "neutral"}>
                {provider.enabled ? t("settings.sso.enabled") : t("settings.sso.disabled")}
              </Badge>
            </span>
            <span className="type-body-sm break-words text-subtle-foreground">
              {t(`settings.sso.kinds.${provider.kind}`)}
              {" · "}
              {provider.linkCount === 0
                ? t("settings.sso.noLinks")
                : t("settings.sso.linkCount", { count: provider.linkCount })}
            </span>
          </span>
          <Button
            variant="secondary"
            aria-label={t("settings.sso.editNamed", { name: provider.name })}
            onClick={() => {
              onEdit(provider);
            }}
          >
            {t("settings.sso.edit")}
          </Button>
        </li>
      ))}
    </ul>
  );
}
