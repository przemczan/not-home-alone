import type { EnabledSsoProvider } from "@nothomealone/contracts";
import { Button } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";

interface SsoProviderButtonsProps {
  readonly providers: readonly EnabledSsoProvider[];
  /** A button's words for a provider, such as "Continue with Google". */
  readonly label: (provider: EnabledSsoProvider) => string;
  /** The provider being started, whose button spins; the others wait. */
  readonly pendingId: string | undefined;
  readonly disabled?: boolean;
  /** Whether an "or" leads them, after a form. */
  readonly divider?: boolean;
  readonly onPick: (provider: EnabledSsoProvider) => void;
}

/**
 * The enabled SSO providers under a form, after an "or": one full-width button each. Nothing shows
 * while there is none.
 */
export function SsoProviderButtons({
  providers,
  label,
  pendingId,
  disabled = false,
  divider = true,
  onPick,
}: SsoProviderButtonsProps) {
  const { t } = useTranslation("accounts");
  if (providers.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {divider ? (
        <p className="m-0 flex items-center gap-3 type-body-sm text-subtle-foreground">
          <span aria-hidden="true" className="h-px flex-1 bg-border" />
          {t("sso.or")}
          <span aria-hidden="true" className="h-px flex-1 bg-border" />
        </p>
      ) : null}
      {providers.map((provider) => (
        <Button
          key={provider.id}
          variant="secondary"
          size="lg"
          fullWidth
          loading={pendingId === provider.id}
          disabled={disabled || (pendingId !== undefined && pendingId !== provider.id)}
          onClick={() => {
            onPick(provider);
          }}
        >
          {label(provider)}
        </Button>
      ))}
    </div>
  );
}
