import type { EnabledSsoProvider } from "@nothomealone/contracts";
import { Button } from "@nothomealone/design-system";
import { OrLine } from "./signed-out-card.tsx";

interface SsoProviderButtonsProps {
  readonly providers: readonly EnabledSsoProvider[];
  /** A button's words for a provider, such as "Continue with Google". */
  readonly label: (provider: EnabledSsoProvider) => string;
  /** The provider being started, whose button spins; the others wait. */
  readonly pendingId: string | undefined;
  readonly disabled?: boolean;
  /** Whether an "or" leads them, after a form; not inside `SignedOutAlternatives`, which has its own. */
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
  if (providers.length === 0) return null;
  const buttons = (
    <div className="flex flex-col gap-2">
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
  if (!divider) return buttons;
  return (
    <div className="flex flex-col gap-3">
      <OrLine />
      {buttons}
    </div>
  );
}
