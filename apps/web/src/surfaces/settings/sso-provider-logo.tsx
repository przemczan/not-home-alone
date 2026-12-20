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

/** Facebook's "f" in its blue circle, the white "f" kept white in either theme. */
function FacebookLogo() {
  /* oxlint-disable nha-design-system/no-raw-style-values -- Facebook's mark keeps Facebook's own colours, in either theme. */
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true">
      {/* Behind the mark, so its cut-out "f" shows white rather than the tile. */}
      <circle cx="12" cy="12" r="11.5" fill="#FFFFFF" />
      <path
        fill="#0866FF"
        d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"
      />
    </svg>
  );
  /* oxlint-enable nha-design-system/no-raw-style-values */
}

/** Microsoft's four squares, in Microsoft's own colours. */
function MicrosoftLogo() {
  /* oxlint-disable nha-design-system/no-raw-style-values -- Microsoft's mark keeps Microsoft's own colours, in either theme. */
  return (
    <svg viewBox="-1 -1 23 23" width={20} height={20} aria-hidden="true">
      <rect x="0" y="0" width="10" height="10" fill="#F25022" />
      <rect x="11" y="0" width="10" height="10" fill="#7FBA00" />
      <rect x="0" y="11" width="10" height="10" fill="#00A4EF" />
      <rect x="11" y="11" width="10" height="10" fill="#FFB900" />
    </svg>
  );
  /* oxlint-enable nha-design-system/no-raw-style-values */
}

/** Apple's mark, monochrome as Apple asks of it: in the text's colour, so it suits either theme. */
function AppleLogo() {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} fill="currentColor" aria-hidden="true">
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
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
      {kind === "facebook" ? <FacebookLogo /> : null}
      {kind === "microsoft" ? <MicrosoftLogo /> : null}
      {kind === "apple" ? <AppleLogo /> : null}
      {kind === "oidc" ? <Icon name="key-round" size={20} /> : null}
    </span>
  );
}
