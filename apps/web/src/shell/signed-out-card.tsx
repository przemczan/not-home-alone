import { Card, PageLayout, PRODUCT_NAME } from "@nothomealone/design-system";
import darkLogo from "@nothomealone/design-system/brand/logo-full-dark.svg";
import lightLogo from "@nothomealone/design-system/brand/logo-full-light.svg";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useShownTheme } from "./shown-theme.ts";

const fullLogo = { light: lightLogo, dark: darkLogo } as const;

interface SignedOutCardProps {
  /** The page's heading. */
  readonly title: string;
  /** A line or two under the heading. */
  readonly description?: string | undefined;
  /** The family's name, on a link only someone the family chose holds (product decision 0016). */
  readonly familyName?: string | undefined;
  readonly children?: ReactNode;
}

/**
 * Sign-in and set-up inside the shell's signed-out frame: the full logo drawn for the theme in use
 * (docs/design-system/spec.md#logo), above a card holding the page. It is AuthLayout's look
 * without its `<main>`, which the shell already gives.
 */
export function SignedOutCard({ title, description, familyName, children }: SignedOutCardProps) {
  const { t } = useTranslation();
  const theme = useShownTheme();
  return (
    <PageLayout width="narrow">
      <div className="mx-auto flex w-full max-w-95 flex-col gap-6 md:pt-6">
        {/* The full logo at 32px high, above its 24px minimum. */}
        <img src={fullLogo[theme]} alt={PRODUCT_NAME} className="mx-auto block h-8 w-auto" />
        <Card variant="raised" padding="lg">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              {familyName === undefined ? null : (
                <p className="m-0 type-body-sm break-words text-muted-foreground">
                  {t("familyName", { name: familyName })}
                </p>
              )}
              <h1 className="m-0 type-section-title break-words text-foreground">{title}</h1>
              {description === undefined ? null : (
                <p className="m-0 type-body break-words text-muted-foreground">{description}</p>
              )}
            </div>
            {children}
          </div>
        </Card>
      </div>
    </PageLayout>
  );
}
