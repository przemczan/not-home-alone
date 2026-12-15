import type { SsoProviderKind } from "@nothomealone/contracts";
import { Icon, cn } from "@nothomealone/design-system";

/** Google's four-colour G, as Google asks it to be shown on a sign-in choice. */
function GoogleLogo() {
  /* oxlint-disable nha-design-system/no-raw-style-values -- Google's mark keeps Google's own colours, in either theme. */
  return (
    <svg viewBox="0 0 48 48" width={20} height={20} aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"
      />
    </svg>
  );
  /* oxlint-enable nha-design-system/no-raw-style-values */
}

/** Lucide's GitHub mark, which the design system's icons leave out as a brand. */
function GitHubLogo() {
  return (
    <svg
      viewBox="0 0 24 24"
      width={20}
      height={20}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </svg>
  );
}

interface SsoProviderLogoProps {
  readonly kind: SsoProviderKind;
  /** The tile's side: 40px in lists and choices, 36px in the dialog's kind picker. */
  readonly size?: "md" | "sm";
}

/**
 * A provider's logo on its tile. An OpenID Connect provider is the family's own, so it gets a key
 * on the brand's tint rather than someone else's mark.
 */
export function SsoProviderLogo({ kind, size = "md" }: SsoProviderLogoProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid flex-none place-items-center rounded-md border border-solid",
        size === "md" ? "size-10" : "size-9",
        kind === "oidc"
          ? "border-transparent bg-brand-subtle text-brand-subtle-foreground"
          : "border-border bg-card text-foreground",
      )}
    >
      {kind === "google" ? <GoogleLogo /> : null}
      {kind === "github" ? <GitHubLogo /> : null}
      {kind === "oidc" ? <Icon name="key-round" size={20} /> : null}
    </span>
  );
}
