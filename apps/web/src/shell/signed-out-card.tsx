import { Alert, Card, cn, Icon } from "@nothomealone/design-system";
import type { FormEvent, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";

interface SignedOutCardProps {
  /** The page's heading, its one h1. */
  readonly title: string;
  /** A line or two under the heading. */
  readonly description?: string | undefined;
  /** The family's name, on a link only someone the family chose holds (product decision 0016). */
  readonly familyName?: string | undefined;
  /** Above the heading, such as set-up's steps. */
  readonly above?: ReactNode;
  /** 520px instead of 440px, for a page with more to read than a form. */
  readonly wide?: boolean;
  readonly children?: ReactNode;
}

/**
 * Sign-in, set-up, joining and a new password inside the shell's signed-out frame, whose app bar
 * already shows the full logo: one raised card, 440px wide at most (520px when `wide`), 64px from the top
 * from 768px (the frame's 32px padding and as much again) and 16px on phones, the frame's own.
 */
export function SignedOutCard({
  title,
  description,
  familyName,
  above,
  wide = false,
  children,
}: SignedOutCardProps) {
  return (
    <div className={cn("mx-auto flex w-full flex-col md:pt-8", wide ? "max-w-130" : "max-w-110")}>
      <Card
        variant="raised"
        padding="none"
        className="shadow-sm md:shadow-md"
        bodyClassName="flex flex-col gap-6 px-5 py-6 md:p-8"
      >
        {above}
        <div className="flex flex-col gap-1.5">
          {familyName === undefined ? null : (
            <p className="m-0 flex items-center gap-1.5 type-label break-words text-brand-subtle-foreground">
              <Icon name="house-heart" size={16} />
              {familyName}
            </p>
          )}
          <h1 className="m-0 type-page-title break-words text-foreground">{title}</h1>
          {description === undefined ? null : (
            <p className="m-0 type-body-sm break-words text-muted-foreground">{description}</p>
          )}
        </div>
        {children}
      </Card>
    </div>
  );
}

interface SignedOutFormProps {
  /** The form, as `useFieldValidation` focuses its first error. */
  readonly formRef?: RefObject<HTMLFormElement | null> | undefined;
  /** A request runs: the fields and actions are read-only meanwhile. */
  readonly busy: boolean;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  readonly children: ReactNode;
}

/** The card's form: its fields 16px apart, read-only while its request runs. */
export function SignedOutForm({ formRef, busy, onSubmit, children }: SignedOutFormProps) {
  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate>
      <fieldset disabled={busy} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        {children}
      </fieldset>
    </form>
  );
}

interface SignedOutActionsProps {
  /** The submit button, on the right. */
  readonly primary: ReactNode;
  /** A button left of the primary, such as Back. */
  readonly secondary?: ReactNode;
  /** A way out on the far left, such as Start over; under the others on phones. */
  readonly far?: ReactNode;
  /** The server's answer, above the actions. */
  readonly error?: string | undefined;
}

/**
 * The form's actions (spec.md › Forms): the server's error in an Alert, then the primary on the
 * right with a secondary to its left and a way out on the far left. On phones they share a grid,
 * the primary half as wide again, or the whole width when alone; the way out goes under them.
 */
export function SignedOutActions({ primary, secondary, far, error }: SignedOutActionsProps) {
  return (
    <div className="flex flex-col gap-4">
      {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
      <div className="grid grid-cols-5 gap-2 pt-1 md:flex md:items-center md:justify-end">
        {far === undefined ? null : (
          <div className="order-last col-span-full justify-self-center md:order-first md:mr-auto">
            {far}
          </div>
        )}
        {/* On phones the secondary takes 2 of 5 columns and the primary the rest, or all 5 alone. */}
        {secondary === undefined ? null : <div className="col-span-2 grid">{secondary}</div>}
        <div className={cn("grid", secondary === undefined ? "col-span-full" : "col-span-3")}>
          {primary}
        </div>
      </div>
    </div>
  );
}

/** The "or" line between a form and the other ways to go on. */
export function OrLine() {
  const { t } = useTranslation("accounts");
  return (
    <p className="m-0 flex items-center gap-3 type-caption text-subtle-foreground">
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
      {t("sso.or")}
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
    </p>
  );
}

interface SignedOutAlternativesProps {
  /** Names the list, such as "Other ways to sign in". */
  readonly label?: string | undefined;
  /** Full-width outline buttons: a passkey first, then the SSO providers. */
  readonly children: ReactNode;
}

/** Other ways in, under the form after the "or" line: one full-width button each. */
export function SignedOutAlternatives({ label, children }: SignedOutAlternativesProps) {
  return (
    <div className="flex flex-col gap-4">
      <OrLine />
      <div role="group" aria-label={label} className="flex flex-col gap-2">
        {children}
      </div>
    </div>
  );
}
